import { z } from "zod";
import type { Admin, OrgBillingRow, PlanRow } from "./billing.server";
import type { BillingInterval } from "./billing-shared";

const bases = { sandbox: "https://api-sandbox.asaas.com/v3", live: "https://api.asaas.com/v3" };
type Mode = keyof typeof bases;
type Config = { mode: Mode; key: string; token: string; testOrg?: string };
const id = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
const invoice = z.object({
  id,
  customer: id,
  subscription: id,
  status: z.string(),
  value: z.number().positive(),
  billingType: id,
  dueDate: z.iso.date(),
  invoiceUrl: z.string().nullish(),
  deleted: z.boolean().optional(),
  paymentDate: z.iso.date().nullish(),
  confirmedDate: z.iso.date().nullish(),
});

export function configuration(env = process.env): Config | null {
  const mode = env.ASAAS_ENV;
  if (mode !== "live" && mode !== "sandbox") return null;
  const prefix = mode === "live" ? "ASAAS_LIVE_" : "ASAAS_SANDBOX_";
  const key = env[prefix + "API_KEY"],
    token = env[prefix + "WEBHOOK_TOKEN"],
    testOrg = env.ASAAS_SANDBOX_ORG_ID;
  if (!key || !token || token.length < 32 || key === token) return null;
  if (mode === "live" ? env.ASAAS_ENABLE_LIVE !== "true" : !testOrg) return null;
  return { mode, key, token, testOrg };
}
export function checkoutMode(org: string) {
  const config = configuration();
  if (!process.env.ASAAS_ENV) return "stripe";
  if (!config || (config.mode === "sandbox" && config.testOrg !== org)) return "disabled";
  return config.mode;
}
export function invoiceLink(value: string | null | undefined, mode: Mode) {
  if (!value) return null;
  const url = new URL(value);
  const hosts = mode === "live" ? ["www.asaas.com", "asaas.com"] : ["sandbox.asaas.com"];
  if (url.protocol !== "https:" || !hosts.includes(url.host) || url.username || url.password)
    throw new Error("Fatura inválida");
  return url.href;
}
async function api(config: Config, path: string, method = "GET", body?: unknown) {
  const response = await fetch(bases[config.mode] + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      access_token: config.key,
      "User-Agent": "JurisMind/1.0",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error("Asaas HTTP " + response.status);
  return (await response.json()) as unknown;
}
function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
type Order = {
  id: string;
  plan_id: string;
  amount_cents: number;
  cycle: string;
  customer_id: string | null;
  subscription_id: string | null;
  organization_id: string;
};
export async function checkout(
  admin: Admin,
  org: OrgBillingRow,
  plan: PlanRow,
  interval: BillingInterval,
) {
  const config = configuration();
  if (!config || checkoutMode(org.id) !== config.mode) throw new Error("Indisponível");
  const amount = interval === "year" ? plan.yearly_price_cents : plan.monthly_price_cents;
  const tax = (org.tax_id ?? "").replace(/\D/g, "");
  if (
    !amount ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    plan.currency !== "BRL" ||
    !plan.active ||
    plan.archived_at ||
    plan.is_trial_default ||
    ![11, 14].includes(tax.length) ||
    !org.billing_email ||
    !["trial", "active"].includes(org.status)
  )
    return { error: "Confira o plano, o CPF/CNPJ e o e-mail financeiro do escritório." };
  const existing = await admin
    .from("organization_subscriptions")
    .select("provider,status,external_subscription_id")
    .eq("organization_id", org.id)
    .maybeSingle();
  if (existing.error) throw new Error("Não foi possível consultar a assinatura");
  if (
    existing.data &&
    (["active", "past_due", "suspended"].includes(existing.data.status) ||
      (existing.data.external_subscription_id && existing.data.status !== "cancelled"))
  )
    return { error: "O escritório já tem uma assinatura. Verifique a gestão da assinatura." };

  // Uma reserva por escritório e ambiente. O perdedor da corrida nunca repete o POST.
  const record = {
    organization_id: org.id,
    environment: config.mode,
    plan_id: plan.id,
    cycle: interval,
    amount_cents: amount,
  };
  const claim = await admin.from("asaas_orders").insert(record).select("*").single();
  if (claim.error && claim.error.code !== "23505") throw new Error("Falha na reserva");
  const order: Order =
    claim.data ??
    (
      await admin
        .from("asaas_orders")
        .select("*")
        .eq("environment", config.mode)
        .eq("organization_id", org.id)
        .is("closed_at", null)
        .single()
    ).data;
  if (
    !order ||
    order.plan_id !== plan.id ||
    order.cycle !== interval ||
    order.amount_cents !== amount
  )
    return {
      error: "Já existe outra contratação em andamento. Confira a fatura antes de prosseguir.",
    };
  const save = async (patch: Partial<Order>) => {
    const result = await admin
      .from("asaas_orders")
      .update(patch)
      .eq("id", order.id)
      .is("closed_at", null)
      .select("id")
      .single();
    if (result.error || !result.data) throw new Error("Falha ao vincular a assinatura");
    Object.assign(order, patch);
  };
  if (claim.data) {
    const customer = z.object({ id }).parse(
      await api(config, "/customers", "POST", {
        name: org.legal_name || org.name,
        cpfCnpj: tax,
        email: org.billing_email,
        externalReference: org.id,
      }),
    );
    await save({ customer_id: customer.id });
    const sub = z.object({ id }).parse(
      await api(config, "/subscriptions", "POST", {
        customer: customer.id,
        billingType: "UNDEFINED",
        cycle: interval === "year" ? "YEARLY" : "MONTHLY",
        nextDueDate: today(),
        value: amount / 100,
        externalReference: order.id,
        description: "JurisMind – " + plan.name,
      }),
    );
    await save({ subscription_id: sub.id });
  }
  if (!order.subscription_id)
    return {
      error: "Contratação em processamento. Se persistir, solicite a conciliação antes de repetir.",
    };
  const list = z
    .object({ data: z.array(invoice) })
    .parse(await api(config, "/subscriptions/" + id.parse(order.subscription_id) + "/payments"));
  const payment = list.data.find(
    (p) =>
      p.subscription === order.subscription_id &&
      p.customer === order.customer_id &&
      Math.round(p.value * 100) === amount &&
      !p.deleted &&
      ["PENDING", "OVERDUE"].includes(p.status),
  );
  const url = invoiceLink(payment?.invoiceUrl, config.mode);
  return url ? { url } : { error: "Fatura ainda indisponível. Aguarde e consulte novamente." };
}

async function authorized(actual: string | null, expected: string) {
  if (!actual || actual.length > 512) return false;
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(actual), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
export async function webhook(request: Request, getAdmin: () => Promise<Admin>) {
  const config = configuration();
  if (!config || !(await authorized(request.headers.get("asaas-access-token"), config.token)))
    return new Response(null, { status: 401 });
  const parsed = z
    .object({ id, event: id, payment: z.object({ id, subscription: id.nullish() }).optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const event = parsed.data;
  if (!event.event.startsWith("PAYMENT_") || !event.payment?.subscription)
    return Response.json({ ignored: true });
  try {
    const admin = await getAdmin();
    const { data, error } = await admin
      .from("asaas_orders")
      .select("*")
      .eq("environment", config.mode)
      .eq("subscription_id", event.payment.subscription)
      .maybeSingle();
    if (error) throw new Error("Consulta indisponível");
    const order: Order | null = data;
    if (!order) {
      // A criação da cobrança pode preceder a gravação da resposta do POST.
      const sub = z
        .object({ externalReference: z.string().nullish() })
        .parse(await api(config, "/subscriptions/" + event.payment.subscription));
      if (!z.uuid().safeParse(sub.externalReference).success)
        return Response.json({ ignored: true });
      const pending = await admin
        .from("asaas_orders")
        .select("id")
        .eq("environment", config.mode)
        .eq("id", sub.externalReference)
        .maybeSingle();
      if (pending.error || pending.data) throw new Error("Vínculo pendente");
      return Response.json({ ignored: true });
    }
    if (config.mode === "sandbox" && config.testOrg !== order.organization_id)
      throw new Error("Ambiente incorreto");
    // Reconsulta sempre a cobrança: uma notificação atrasada não restaura um pagamento estornado.
    const p = invoice.parse(await api(config, "/payments/" + event.payment.id));
    if (
      p.id !== event.payment.id ||
      p.customer !== order.customer_id ||
      p.subscription !== order.subscription_id ||
      Math.round(p.value * 100) !== order.amount_cents
    )
      throw new Error("Divergência na cobrança");
    const result = await admin.rpc("apply_asaas_payment", {
      _order: order.id,
      _event: event.id,
      _type: event.event,
      _payment: p.id,
      _status: p.deleted ? "DELETED" : p.status,
      _due: p.dueDate,
      _method: p.billingType,
      _paid: p.paymentDate ?? p.confirmedDate ?? null,
      _url: invoiceLink(p.invoiceUrl, config.mode),
    });
    if (result.error) throw new Error("Falha ao registrar cobrança");
    return Response.json({ received: true });
  } catch {
    return new Response("Falha na conciliação", { status: 503 });
  }
}

// Inativar preserva o histórico e não remove cobranças já emitidas.
export async function pauseRenewal(admin: Admin, organization: string, external: string) {
  const config = configuration();
  if (!config || config.mode !== "live") throw new Error("Ambiente incompatível");
  const { data, error } = await admin
    .from("asaas_orders")
    .select("id,customer_id")
    .eq("organization_id", organization)
    .eq("environment", "live")
    .eq("subscription_id", external)
    .is("closed_at", null)
    .single();
  if (error || !data) throw new Error("Assinatura não localizada");
  const path = "/subscriptions/" + id.parse(external);
  const schema = z.object({ id, customer: id, externalReference: z.string(), status: z.string() });
  const current = schema.parse(await api(config, path));
  if (
    current.id !== external ||
    current.customer !== data.customer_id ||
    current.externalReference !== data.id
  )
    throw new Error("Assinatura divergente");
  if (current.status === "INACTIVE") return;
  const result = schema.parse(await api(config, path, "PUT", { status: "INACTIVE" }));
  if (result.status !== "INACTIVE" || result.id !== external)
    throw new Error("Cancelamento pendente");
}
