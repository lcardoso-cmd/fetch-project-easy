import { describe, expect, it } from "vitest";
import { documentScope, runDbTool, type DocumentScope } from "./chat-db-tools.server";

const docs = [
  { id: "ok", filename: "Exemplo dos autos.pdf" },
  { id: "internal", filename: "Confidencial interno.pdf" },
  { id: "unselected", filename: "Outro autos.pdf" },
  { id: "foreign", filename: "Outro caso.pdf" },
].map((d) => ({ ...d, page_count: 18, page_offset: 0, processing_status: "ready",
  document_chunks: [{ count: 2 }], created_at: "2026-01-01T00:00:00Z" }));

const content = [
  { document_id: "ok", content: "Pedido 7.3: R$ 1.200,00", page_start: 4,
    metadata: { folio: 16, folio_verified: true }, page_end: 4, section_title: null },
  ...["internal", "unselected", "foreign"].map((id) => ({
    document_id: id, content: "MARCADOR FORA DA SELEÇÃO " + id, page_start: 3,
    metadata: {}, page_end: 3, section_title: null,
  })),
];
type Filter = { table: string; op: string; args: unknown[] };
function client(chunks=content) {
  const calls: Filter[] = [];
  // Respostas sintéticas deliberadamente misturadas (defesa em profundidade):
  // cada consulta deve ter os filtros reais e a resposta não pode expor os outros IDs.
  const make = (table: string) => {
    const rows = table === "documents" ? docs : table === "document_chunks" ? chunks :
      table === "document_image_pages" ? content.map((c) => ({
        document_id:c.document_id, description:c.content, page_number:1, label:"Imagem",
      })) : [];
    const chain: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in", "order", "limit", "gte", "lte", "neq", "ilike", "or"]) {
      chain[op] = (...args: unknown[]) => { calls.push({ table, op, args }); return chain; };
    }
    chain.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(r);
    chain.maybeSingle = async () => ({ data: null, error: null });
    return chain;
  };
  return { calls, supabase: { from: make } };
}
const scope = documentScope(docs.slice(0, 3), new Set(["ok", "internal"]), ["internal"], ["ok", "internal", "foreign", "unselected"]);
function run(name:string,args:Record<string,unknown>={}, scopeOverride:DocumentScope=scope, fixture=client()) {
  return { fixture, result: runDbTool({ supabase: fixture.supabase, organizationId:"org-ok", caseId:"case-ok",
    userId:"user-ok", name, args, documentScope:scopeOverride }) };
}
function assertTenant(filters: Filter[], table: string) {
  expect(filters).toContainEqual({ table, op:"eq", args:["organization_id","org-ok"] });
  expect(filters).toContainEqual({ table, op:"eq", args:["case_id","case-ok"] });
}
describe("Escopo das consultas documentais do agente", () => {
  it("intersecta a seleção explícita com documentos não internos e IDs do caso", () => {
    expect(scope).toEqual({ metadataIds:["ok"], contentIds:["ok"] });
    expect(documentScope(docs, new Set(), [], ["ok"])).toEqual({ metadataIds:[], contentIds:[] });
    expect(documentScope(docs.slice(0, 3), null, ["internal"], ["ok","internal","foreign"]))
      .toEqual({ metadataIds:["ok","unselected"], contentIds:["ok"] });
  });
  it("lista somente metadados autorizados e contabiliza somente os trechos do escopo", async () => {
    const list = run("list_case_documents");
    expect(await list.result).toMatchObject({ total:1, documents:[{document_id:"ok"}] });
    assertTenant(list.fixture.calls, "documents");
    expect(list.fixture.calls).toContainEqual({ table:"documents", op:"in", args:["id",["ok"]] });
    const overview = run("case_overview");
    expect(await overview.result).toMatchObject({ documentos:{total:1, legiveis:1, nomes_base:["Exemplo dos autos.pdf"]}, trechos_indexados:2 });
  });
  it("não lê documentos internos, não selecionados ou de outro caso por ID ou nome", async () => {
    for (const id of ["internal","unselected","foreign"]) {
      const call = run("read_document_pages", { document_id:id });
      expect(await call.result).toHaveProperty("error");
      expect(call.fixture.calls.some((f)=>f.table==="document_chunks")).toBe(false);
    }
    const named = run("read_document_pages", { filename_contains:"interno" });
    expect(await named.result).toHaveProperty("error");
    const good = run("read_document_pages", { document_id:"ok", page_from:4, page_to:4 });
    const result = await good.result;
    expect(JSON.stringify(result)).toContain("fl. 16 dos autos");
    expect(JSON.stringify(result)).not.toContain("MARCADOR FORA");
    assertTenant(good.fixture.calls, "document_chunks");
  });
  it("preserva filtro textual, folha comprovada e escopo em busca literal", async () => {
    const call = run("search_case_documents", { term:"7.3%_" });
    const result = await call.result;
    expect(result).toMatchObject({ ocorrencias:1, resultados:[{document_id:"ok", folha_verificada:16}] });
    expect(JSON.stringify(result)).not.toContain("MARCADOR FORA");
    expect(call.fixture.calls).toContainEqual({ table:"document_chunks", op:"in", args:["document_id",["ok"]] });
    expect(call.fixture.calls).toContainEqual({ table:"document_chunks",op:"ilike",args:["content","%7.3\\%\\_%"] });
    assertTenant(call.fixture.calls, "document_chunks");
  });
  it("não retorna descrições visuais excluídas", async () => {
    const call = run("list_image_pages");
    expect(await call.result).toMatchObject({ total:1, paginas:[{ document_id:"ok" }] });
    assertTenant(call.fixture.calls, "document_image_pages");
    expect(await run("list_image_pages", { document_id:"internal" }).result).toHaveProperty("error");
  });
  it("seleção vazia não efetua qualquer leitura documental", async () => {
    const empty:DocumentScope={metadataIds:[],contentIds:["ok","internal"]};
    for (const name of ["list_case_documents","read_document_pages","search_case_documents","list_image_pages"]) {
      const c=run(name,{ term:"Pedido",document_id:"ok" },empty);
      const r=await c.result;
      expect(JSON.stringify(r)).not.toContain("Pedido 7.3");
      expect(c.fixture.calls).toHaveLength(0);
    }
  });
  it("não anuncia leitura integral ao atingir limite de trechos", async () => {
    const fixture=client(Array.from({length:61},()=>content[0]));
    const {result}=run("read_document_pages", {document_id:"ok"},scope,fixture);
    expect(await result).toMatchObject({truncado:true,documentos:[{paginas_retornadas:1,trechos_retornados:60}]});
  });
});
