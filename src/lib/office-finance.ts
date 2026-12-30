import { monthlyEquivalentCents } from "./billing-shared";

type Entry = { organization_id: string; status: string; environment: string | null };
type Subscription = Entry & { provider: string; amount_cents: number; billing_interval: string };
type Invoice = Entry & { origin: string; total_cents: number; due_date: string | null };
type Payment = Entry & { provider: string; amount_cents: number };
export function businessDate(now: number) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(now);
}
export function financialPosition(
  subs: Subscription[],
  invoices: Invoice[],
  paymentsThisMonth: Payment[],
  today: string,
) {
  const active = new Set<string>();
  const late = new Set<string>();
  let mrrCents = 0,
    openInvoiceCents = 0,
    overdueInvoiceCents = 0,
    receivedCents = 0;
  for (const sub of subs) {
    if (sub.provider !== "manual" && sub.environment !== "live") continue;
    if (sub.status === "past_due") late.add(sub.organization_id);
    if (sub.status !== "active" || !(sub.amount_cents > 0)) continue;
    active.add(sub.organization_id);
    mrrCents += monthlyEquivalentCents(sub.amount_cents, sub.billing_interval);
  }
  for (const invoice of invoices) {
    if (invoice.origin !== "manual" && invoice.environment !== "live") continue;
    if (invoice.status !== "open" && invoice.status !== "overdue") continue;
    openInvoiceCents += invoice.total_cents;
    if (
      invoice.status === "overdue" ||
      (invoice.due_date && invoice.due_date.slice(0, 10) < today)
    ) {
      overdueInvoiceCents += invoice.total_cents;
      late.add(invoice.organization_id);
    }
  }
  for (const payment of paymentsThisMonth) {
    if (
      payment.status === "succeeded" &&
      (payment.provider === "manual" || payment.environment === "live")
    )
      receivedCents += payment.amount_cents;
  }
  return {
    mrrCents,
    openInvoiceCents,
    overdueInvoiceCents,
    receivedCents,
    payingCustomers: active.size,
    late,
  };
}
