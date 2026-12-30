// Executar na raiz do projeto com @electric-sql/pglite em ambiente de teste.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const pg = new PGlite();
const path = "supabase/migrations/";
const base = readFileSync(
  path + readdirSync(path).find((n) => n.startsWith("20260903131701")),
  "utf8",
).split("\n");
const part = (first, last) => base.slice(first - 1, last).join("\n");
const value = async (sql, params = []) => Object.values((await pg.query(sql, params)).rows[0])[0];
try {
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create table public.cases(id uuid primary key);
    ${part(6, 97)}
    ${part(120, 133)}
    create function public.has_org_permission(uuid,uuid,public.org_permission) returns boolean
      language sql as $$ select true $$;`);
  await pg.exec(readFileSync("drizzle/migrations/0004_office_access.sql", "utf8"));
  const owner = crypto.randomUUID(),
    invited = crypto.randomUUID(),
    other = crypto.randomUUID();
  const org = await value(
    "insert into organizations(name,created_by_user_id) values('Teste',$1) returning id",
    [owner],
  );
  await pg.query(
    "insert into organization_memberships(organization_id,user_id,role) values ($1,$2,'owner')",
    [org, owner],
  );
  await pg.query(
    "insert into auth.users values($1,'a@example.org',now()),($2,'b@example.org',now())",
    [invited, other],
  );
  const invite = (token) =>
    pg.query(
      "insert into organization_invitations(organization_id,email,token,invited_by_user_id) values($1,'A@example.org',$2,$3)",
      [org, token, owner],
    );
  const accept = (token, user = invited) =>
    pg.query(
      "update organization_invitations set status='accepted',accepted_by_user_id=$2 where token=$1",
      [token, user],
    );
  await invite("first");
  await assert.rejects(invite("duplicate"));
  await assert.rejects(accept("first", other));
  await pg.exec("update organization_invitations set token='second' where token='first'");
  assert.equal((await accept("first")).affectedRows, 0);
  await accept("second");
  assert.equal(
    await value("select role from organization_memberships where user_id=$1", [invited]),
    "lawyer",
  );
  await assert.rejects(accept("second"));
  await invite("stale");
  await pg.query("update organization_memberships set status='revoked' where user_id=$1", [
    invited,
  ]);
  await assert.rejects(accept("stale"));
  assert.equal(
    await value("select status from organization_memberships where user_id=$1", [invited]),
    "revoked",
  );
  await pg.query(
    "insert into organization_member_permissions(organization_id,user_id,permission) values($1,$2,'billing.view')",
    [org, invited],
  );
  await pg.exec("insert into cases values(gen_random_uuid())");
  await pg.query(
    "insert into case_access(case_id,organization_id,user_id) select id,$1,$2 from cases",
    [org, invited],
  );
  await invite("third");
  await accept("third");
  for (const table of ["case_access", "organization_member_permissions"])
    assert.equal(await value("select count(*)::int from " + table), 0);
  await invite("expired");
  await pg.exec(
    "update organization_invitations set expires_at=now()-interval '1 day' where token='expired'",
  );
  await assert.rejects(accept("expired"));
  assert.equal(
    await value("select has_table_privilege('authenticated','organization_invitations','select')"),
    false,
  );
  console.log(
    "OK — convite único, destinatário, renovação, aceite, revogação, expiração e reingresso",
  );
} finally {
  await pg.close();
}
