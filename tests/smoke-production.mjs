// Executar localmente após o build. Nenhuma chamada deve sair do processo.
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://example.invalid";
process.env.SUPABASE_PUBLISHABLE_KEY = "local-test";
delete process.env.ASAAS_ENV;
const requests = [];
globalThis.fetch = async () => {
  requests.push("unexpected");
  throw new Error("Rede desativada");
};
const app = (await import("../.output/server/index.mjs")).default;
const expected = [
  ["/", 200],
  ["/entrar", 200],
  ["/privacidade", 200],
  ["/termos", 200],
  ["/api/chat/stream", 401],
  ["/api/public/jobs/run", 401],
  ["/api/public/payments/webhook?provider=asaas", 401],
  ...["pdf", "petition", "presentation", "table", "transcribe", "transcribe-stream"].map((t) => [
    "/api/tools/" + t,
    401,
  ]),
];
for (const [path, status] of expected) {
  const response = await app.fetch(
    new Request("https://example.invalid" + path, {
      method: path.startsWith("/api/") ? "POST" : "GET",
    }),
    {},
    { waitUntil: () => {} },
  );
  assert.equal(response.status, status, path);
  await response.text();
}
assert.equal(requests.length, 0);
console.log(expected.length + " rotas verificadas sem conexão externa.");
