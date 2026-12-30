import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkout, checkoutMode, configuration, invoiceLink, webhook } from "./asaas.server";
import type { Admin, OrgBillingRow, PlanRow } from "./billing.server";

const org = {
  id: "org1",
  tax_id: "12345678901",
  name: "Teste",
  billing_email: "a@example.invalid",
  status: "trial",
} as OrgBillingRow;
const plan = {
  id: "plan",
  active: true,
  currency: "BRL",
  monthly_price_cents: 7590,
  yearly_price_cents: 75000,
} as PlanRow;
const token = "a".repeat(32);
const order = {
  id: "order",
  organization_id: org.id,
  customer_id: "cus_1",
  subscription_id: "sub_1",
  plan_id: plan.id,
  amount_cents: 7590,
  cycle: "month",
};
const payment = {
  id: "pay_1",
  value: 75.9,
  subscription: "sub_1",
  customer: "cus_1",
  billingType: "PIX",
  dueDate: "2026-12-29",
  status: "PENDING",
  invoiceUrl: "https://sandbox.asaas.com/i/pay_1",
};
function database(repeated = false) {
  const rpc = vi.fn(async () => ({ error: null, data: "sandbox" }));
  const from = (name: string) => {
    let insert = false;
    const q = {
      eq: () => q,
      select: () => q,
      is: () => q,
      insert: () => {
        insert = true;
        return q;
      },
      update: () => q,
      single: async () =>
        insert && repeated ? { error: { code: "23505" } } : { data: { ...order } },
      maybeSingle: async () => ({ data: name === "asaas_orders" ? order : null }),
    };
    return q;
  };
  return { rpc, from } satisfies Admin;
}
function request(secret = token) {
  return new Request("https://example.invalid", {
    method: "POST",
    headers: { "asaas-access-token": secret },
    body: JSON.stringify({
      event: "PAYMENT_RECEIVED",
      id: "evt1",
      payment: { ...payment, status: "RECEIVED" },
    }),
  });
}
describe("Asaas", () => {
  beforeEach(() => {
    vi.stubEnv("ASAAS_ENV", "sandbox");
    vi.stubEnv("ASAAS_SANDBOX_API_KEY", "sandbox-ficticio");
    vi.stubEnv("ASAAS_SANDBOX_WEBHOOK_TOKEN", token);
    vi.stubEnv("ASAAS_SANDBOX_ORG_ID", org.id);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("não habilita produção com credenciais ou ambiente incompletos", () => {
    expect(
      configuration({
        ASAAS_ENV: "live",
        ASAAS_LIVE_API_KEY: "x",
        ASAAS_LIVE_WEBHOOK_TOKEN: token,
      }),
    ).toBeNull();
    expect(configuration({})).toBeNull();
    expect(checkoutMode("outro")).toBe("disabled");
    expect(checkoutMode(org.id)).toBe("sandbox");
  });
  it("bloqueia endereço de fatura externo ou de outro ambiente", () => {
    expect(() => invoiceLink("https://sandbox.asaas.com.outro.invalid/i/a", "sandbox")).toThrow();
    expect(() => invoiceLink(payment.invoiceUrl, "live")).toThrow();
  });
  it("recusa token inválido antes de consultar o banco", async () => {
    const db = vi.fn();
    expect((await webhook(request("invalido"), db)).status).toBe(401);
    expect(db).not.toHaveBeenCalled();
  });
  it("cria cliente, assinatura e abre somente fatura conferida", async () => {
    const http = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "cus_1" }))
      .mockResolvedValueOnce(Response.json({ id: "sub_1" }))
      .mockResolvedValueOnce(Response.json({ data: [payment] }));
    vi.stubGlobal("fetch", http);
    expect(await checkout(database(), org, plan, "month")).toEqual({ url: payment.invoiceUrl });
    expect(JSON.parse(http.mock.calls[1][1].body)).toMatchObject({
      value: 75.9,
      cycle: "MONTHLY",
      customer: "cus_1",
      externalReference: "order",
    });
    expect(
      http.mock.calls.every(([url]) => url.startsWith("https://api-sandbox.asaas.com/v3/")),
    ).toBe(true);
  });
  it("não emite nova cobrança ao repetir o checkout", async () => {
    const http = vi.fn().mockResolvedValueOnce(Response.json({ data: [payment] }));
    vi.stubGlobal("fetch", http);
    expect(await checkout(database(true), org, plan, "month")).toEqual({ url: payment.invoiceUrl });
    expect(http).toHaveBeenCalledTimes(1);
    expect(http.mock.calls[0][1].method).toBe("GET");
  });
  it("reconsulta o provedor e ignora a alegação de quitação do corpo", async () => {
    const db = database();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(payment)));
    expect((await webhook(request(), async () => db)).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith(
      "apply_asaas_payment",
      expect.objectContaining({ _status: "PENDING", _order: order.id }),
    );
  });
  it.each([{ customer: "outro" }, { subscription: "outro" }, { value: 12 }, { id: "outro" }])(
    "impede baixa divergente %o",
    async (patch) => {
      const db = database();
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(Response.json({ ...payment, ...patch })),
      );
      expect((await webhook(request(), async () => db)).status).toBe(503);
      expect(db.rpc).not.toHaveBeenCalled();
    },
  );
});

describe("interrupção da recorrência", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("valida o vínculo e inativa sem apagar cobranças", async () => {
    vi.stubEnv("ASAAS_ENV", "live");
    vi.stubEnv("ASAAS_ENABLE_LIVE", "true");
    vi.stubEnv("ASAAS_LIVE_API_KEY", "ficticio");
    vi.stubEnv("ASAAS_LIVE_WEBHOOK_TOKEN", token);
    const sub = {
      id: order.subscription_id,
      customer: order.customer_id,
      externalReference: order.id,
    };
    const http = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...sub, status: "ACTIVE" }))
      .mockResolvedValueOnce(Response.json({ ...sub, status: "INACTIVE" }));
    vi.stubGlobal("fetch", http);
    const { pauseRenewal } = await import("./asaas.server");
    await pauseRenewal(database(), org.id, sub.id);
    expect(http.mock.calls[1][1].method).toBe("PUT");
    expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({ status: "INACTIVE" });
  });
});
