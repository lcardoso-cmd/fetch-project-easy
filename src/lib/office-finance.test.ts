import { expect, it } from "vitest";
import { businessDate, financialPosition } from "./office-finance";
import { canAssignRole, roleHasPermission } from "./org-permissions";

it("separa pagamento confirmado, contrato ativo e atraso sem duplicar o escritório", () => {
  const p = {
    organization_id: "a",
    environment: "live",
    provider: "asaas",
    amount_cents: 12000,
    status: "succeeded",
  };
  const s = { ...p, status: "active", billing_interval: "year" };
  const i = {
    ...p,
    organization_id: "b",
    origin: "asaas",
    total_cents: 200,
    due_date: "2026-12-28",
    status: "open",
  };
  const result = financialPosition(
    [s, { ...s, organization_id: "b", status: "past_due" }, { ...s, environment: "sandbox" }],
    [i, { ...i, organization_id: "a", due_date: "2026-12-29" }, { ...i, environment: "sandbox" }],
    [
      p,
      { ...p, status: "refunded" },
      { ...p, environment: "sandbox" },
      { ...p, environment: "sandbox", provider: "manual", amount_cents: 500 },
    ],
    "2026-12-29",
  );
  expect(result).toEqual({
    mrrCents: 1000,
    openInvoiceCents: 400,
    overdueInvoiceCents: 200,
    receivedCents: 12500,
    payingCustomers: 1,
    late: new Set(["b"]),
  });
});
it("usa o dia de São Paulo na virada do mês", () => {
  expect(businessDate(Date.parse("2027-01-01T01:01:00Z"))).toBe("2026-12-31");
});
it("titular e administrador convidam advogados sem estender poderes administrativos por padrão", () => {
  for (const role of ["owner", "admin"] as const) {
    expect(roleHasPermission(role, "members.invite")).toBe(true);
    expect(canAssignRole(role, "lawyer")).toBe(true);
  }
  expect(canAssignRole("admin", "owner")).toBe(false);
  expect(canAssignRole("lawyer", "lawyer")).toBe(false);
  for (const permission of ["cases.view_all", "billing.view", "members.invite"] as const)
    expect(roleHasPermission("lawyer", permission)).toBe(false);
});
