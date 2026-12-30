import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const d = new PGlite();
const dir = "supabase/migrations/";
const load = (prefix) =>
  readFileSync(dir + readdirSync(dir).find((n) => n.startsWith(prefix)), "utf8");
const orig = load("20260903131701"),
  billing = load("20260903194349");
const lines = (s, a, b) =>
  s
    .split("\n")
    .slice(a - 1, b)
    .join("\n") + "\n";
try {
  await d.exec("create role authenticated;create role anon;create role service_role bypassrls;");
  await d.exec(lines(orig, 26, 50) + lines(orig, 136, 149) + lines(orig, 163, 228));
  await d.exec(
    lines(billing, 1, 41) +
      lines(billing, 65, 117) +
      lines(billing, 123, 206) +
      lines(billing, 239, 243),
  );
  await d.exec(readFileSync("drizzle/migrations/0003_asaas_billing.sql", "utf8"));
  const one = async (sql, args = []) => Object.values((await d.query(sql, args)).rows[0])[0];
  const org = () =>
    one(
      "insert into organizations(name,created_by_user_id) values ('Teste',gen_random_uuid()) returning id",
    );
  const a = await org(),
    b = await org();
  const plan = await one("insert into plans(code,name) values ('pro','Pro') returning id");
  const order = (org, mode) =>
    one(
      "insert into asaas_orders(organization_id,plan_id,environment,cycle,amount_cents,customer_id,subscription_id) values ($1,$2,$3,'month',7590,'cus_1','sub_1') returning id",
      [org, plan, mode],
    );
  const live = await order(a, "live"),
    sb = await order(b, "sandbox");
  await assert.rejects(order(a, "live"));
  const apply = (id, event, status, payment = "pay1", date = "2030-01-01") =>
    one("select apply_asaas_payment($1,$2,'PAYMENT_UPDATED',$3,$4,$5,'PIX',null,null)", [
      id,
      event,
      payment,
      status,
      date,
    ]);
  await d.exec("set role service_role");
  assert.equal(await apply(sb, "evt1", "RECEIVED"), "sandbox");
  assert.equal(await apply(live, "evt0", "PENDING"), "recorded");
  assert.equal(await one("select count(*) from organization_subscriptions"), 0);
  assert.equal(await apply(live, "evt1", "CONFIRMED"), "active");
  assert.equal(await apply(live, "evt1", "CONFIRMED"), "duplicate");
  assert.equal(await apply(live, "evt2", "RECEIVED"), "active");
  assert.equal(await apply(live, "evt3", "PENDING"), "stale");
  assert.equal(await one("select count(*) from organization_payments"), 1);
  const inv = await one("select id from organization_invoices limit 1");
  await assert.rejects(
    d.query(
      "insert into organization_payments(organization_id,invoice_id,amount_cents,provider) values($1,$2,10,'asaas')",
      [b, inv],
    ),
    (e) => e.code === "23503",
  );
  assert.equal(await apply(live, "evt4", "RECEIVED", "pay2", "2030-02-01"), "active");
  assert.equal(await apply(live, "evt5", "REFUNDED"), "past_cycle");
  assert.equal(await apply(live, "evt6", "REFUNDED", "pay2", "2030-02-01"), "suspended");
  assert.equal(await one("select org_is_active($1)", [a]), false);
  assert.equal(await apply(live, "evt7", "RECEIVED", "pay2", "2030-02-01"), "stale");
  const manual = await one(
    "insert into organization_invoices(number,organization_id,status,total_cents) values('M1',$1,'open',400) returning id",
    [a],
  );
  const settle = (org, value) =>
    d.query(
      "insert into organization_payments(organization_id,invoice_id,amount_cents,provider) values($1,$2,$3,'manual')",
      [org, manual, value],
    );
  await assert.rejects(settle(b, 400));
  await assert.rejects(settle(a, 200));
  await settle(a, 400);
  await assert.rejects(settle(a, 400));
  assert.equal(await one("select status from organization_invoices where id=$1", [manual]), "paid");
  await d.exec("reset role; set role authenticated");
  await assert.rejects(apply(live, "evt8", "RECEIVED"), (e) => e.code === "42501");
  await assert.rejects(
    d.query("update organizations set status='active' where id=$1", [a]),
    (e) => e.code === "42501",
  );
  await assert.rejects(d.query("select * from asaas_orders"), (e) => e.code === "42501");
  console.log(
    "OK local PostgreSQL: transaction, isolation, RLS privileges, retry, payment, stale events, refund",
  );
} catch (e) {
  console.log(
    e.message,
    e.position,
    e.where,
    e.detail,
    e.query?.slice(Math.max(0, +e.position - 70), +e.position + 80),
  );
  process.exitCode = 1;
} finally {
  await d.close();
}
