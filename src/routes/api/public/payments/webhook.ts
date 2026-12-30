/**
 * Webhook público de cobrança (Stripe sandbox/live).
 *
 * Segurança: não há sessão do usuário — a autenticidade vem da assinatura HMAC
 * verificada em `verifyWebhook`. Idempotência via `billing_webhook_events`.
 */
import { createFileRoute } from "@tanstack/react-router";
import type { BillingEnvironment } from "@/lib/billing-shared";

async function processEvent(
  event: { id?: string; type: string; data: { object: any } },
  env: BillingEnvironment,
) {
  const B = await import("@/lib/billing.server");
  const admin = await B.getAdmin();
  if (!event.id) throw new Error("Evento sem identificação");
  const eventId = event.id;

  // Idempotência: insere primeiro; conflito = evento já processado.
  const claim = await admin
    .from("billing_webhook_events")
    .insert({
      provider: "stripe",
      environment: env,
      external_event_id: eventId,
      type: event.type,
      attempts: 1,
      status: "received",
    })
    .select("id")
    .maybeSingle();

  let rowId = claim.data?.id;
  if (claim.error) {
    if (claim.error.code !== "23505") throw new Error("Registro indisponível");
    const current = await admin
      .from("billing_webhook_events")
      .select("id,status,attempts,processed_at,created_at")
      .eq("provider", "stripe")
      .eq("external_event_id", eventId)
      .eq("environment", env)
      .single();
    if (current.error || !current.data) throw new Error("Evento indisponível");
    const row = current.data;
    if (["processed", "ignored"].includes(row.status)) return { duplicated: true };
    if (
      row.status !== "failed" &&
      Date.parse(row.processed_at ?? row.created_at) > Date.now() - 120000
    )
      throw new Error("Evento em andamento");
    const retry = await admin
      .from("billing_webhook_events")
      .update({
        status: "received",
        attempts: row.attempts + 1,
        error: null,
        processed_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("status", row.status)
      .eq("attempts", row.attempts)
      .select("id")
      .single();
    if (retry.error || !retry.data) throw new Error("Evento em andamento");
    rowId = row.id;
  }
  if (!rowId) throw new Error("Evento indisponível");

  try {
    const object = event.data?.object;
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await B.syncSubscriptionFromProvider(admin, object, env);
        break;

      case "invoice.created":
      case "invoice.finalized":
      case "invoice.updated":
      case "invoice.paid":
      case "invoice.payment_succeeded":
      case "invoice.payment_failed":
      case "invoice.marked_uncollectible":
      case "invoice.voided":
        await B.syncInvoiceFromProvider(admin, object, env);
        break;

      case "payment_intent.succeeded":
      case "payment_intent.payment_failed":
      case "charge.succeeded":
      case "charge.failed":
      case "charge.refunded":
        if (
          !(await B.syncPaymentFromProvider(
            admin,
            {
              externalPaymentId: object.payment_intent?.id ?? object.payment_intent ?? object.id,
              customerId: object.customer?.id ?? object.customer,
              externalInvoiceId: object.invoice?.id ?? object.invoice,
              amountCents: object.amount_received || object.amount,
              status: object.refunded
                ? "refunded"
                : event.type.endsWith("failed")
                  ? "failed"
                  : "succeeded",
              methodSummary:
                object.payment_method_details?.type ?? object.payment_method_types?.[0],
              paidAt: object.created ? new Date(object.created * 1000).toISOString() : undefined,
            },
            env,
          ))
        )
          throw new Error("Cliente não conciliado");
        break;

      // O vínculo já é gravado no servidor por ensureProviderCustomer.
      case "checkout.session.completed":
        break;

      default:
        break;
    }

    if (rowId) {
      const result = await admin
        .from("billing_webhook_events")
        .update({ status: "processed", processed_at: new Date().toISOString() })
        .eq("id", rowId);
      if (result.error) throw new Error("Falha ao registrar processamento");
    }
    return { duplicated: false as const };
  } catch (error) {
    if (rowId) {
      await admin
        .from("billing_webhook_events")
        .update({
          status: "failed",
          error: "Falha ao conciliar evento Stripe",
          processed_at: new Date().toISOString(),
        })
        .eq("id", rowId);
    }
    throw error;
  }
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get("provider") === "asaas") {
          const { webhook } = await import("@/lib/asaas.server");
          return webhook(request, async () => (await import("@/lib/billing.server")).getAdmin());
        }
        const rawEnv = params.get("env");
        if (rawEnv !== "sandbox" && rawEnv !== "live") {
          console.error("[payments-webhook] env inválido:", rawEnv);
          return Response.json({ received: true, ignored: "invalid env" });
        }
        const env: BillingEnvironment = rawEnv;
        try {
          const { verifyWebhook } = await import("@/lib/stripe.server");
          const event = await verifyWebhook(request, env);
          const { validateStripeRequest } = await import("@/lib/billing.server");
          validateStripeRequest(env);
          const result = await processEvent(event, env);
          return Response.json({ received: true, duplicated: result.duplicated });
        } catch {
          return new Response("Webhook error", { status: 503 });
        }
      },
    },
  },
});
