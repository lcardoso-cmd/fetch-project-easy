import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareRagRun } from "../chat-rag.server";
const mocks = vi.hoisted(() => ({ embed: vi.fn(async () => [[1,0]]),
  book: vi.fn(async () => ({revision:1,items:[],internal:["internal"],seen:{},by:"",at:"",event:""})) }));
vi.mock("../ai.server", () => ({
  embedTexts: mocks.embed,
  rewriteQuery: vi.fn(),
  rerankChunksDetailed: vi.fn(),
}));
vi.mock("../analysis/vault.server", () => ({
  latest: mocks.book,
  base: () => "synthetic",
}));
vi.mock("../analysis/service.server", () => ({verifiedAgentMemory: async () => []}));
const ids=["ok","internal","unselected"], docs=ids.map(id=>({
  id,filename:id==="ok"?"Autos.pdf":"MARCADOR_ARQUIVO_"+id,
  processing_status:"ready",updated_at:"2026-01-01T00:00:00Z",
  document_chunks:[{id:"chunk-"+id,count:1}],
  page_offset:0,page_count:3,part_index:null,part_count:null,
}));
const chunks=[...ids,"foreign"].map(id=>({
  id:"chunk-"+id,document_id:id,chunk_index:0,
  content:id==="ok"?"Medição sintética verificada":"MARCADOR_TRECHO_"+id,
  source_kind:"text",page_start:2,page_end:2,section_title:null,
  metadata:{folio:12,folio_verified:true},fts_rank:0.9,vector_similarity:0.9,
}));
function supabase() {
  const rpc=vi.fn(async()=>({data:chunks,error:null}));
  const from=vi.fn((table:string)=>{
    const q:Record<string,unknown>={};
    for(const method of ["select","eq","in","order","limit","textSearch","ilike"]) q[method]=()=>q;
    q.maybeSingle=async()=>({data:{id:"case",title:"Caso fictício",
      description:"MARCADOR_DESCRICAO",summary:"MARCADOR_RESUMO"},error:null});
    const rows=table==="documents"?docs:table==="document_chunks"?chunks:[];
    q.then=(r:(v:unknown)=>unknown)=>Promise.resolve({data:rows,error:null}).then(r);
    return q;
  });
  return { rpc,from };
}
function input(selected_doc_ids?:string[]) {
  return { case_id:"case",question:"Oi",selected_doc_ids,model_tier:"fast" as const,
    history:[{role:"assistant" as const,content:"MARCADOR_CONVERSA_ANTERIOR"}] };
}
beforeEach(()=>mocks.embed.mockClear());
describe("Entrada compartilhada das rotas de chat",()=>{
  it("seleção vazia não é convertida em consulta integral dos autos",async()=>{
    const db=supabase();
    const run=await prepareRagRun({supabase:db,userId:"a",organizationId:"org",data:input([])});
    expect(run.selectedDocumentIds).toEqual([]);
    expect(run.citations).toEqual([]);
    expect(JSON.stringify(run.messages)).not.toContain("MARCADOR_");
    expect(mocks.embed).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
    expect(await run.executor("list_case_documents",{})).toMatchObject({total:0,documents:[]});
  });
  it("mantém seleção e exclui internos inclusive de respostas inesperadas de RPC",async()=>{
    const db=supabase();
    const run=await prepareRagRun({supabase:db,userId:"a",organizationId:"org",data:input(["ok","internal"])});
    expect(run.selectedDocumentIds).toEqual(["ok"]);
    expect(run.citations.map(c=>c.document_id)).toEqual(["ok"]);
    expect(run.contextBlock).toContain("Medição sintética");
    expect(JSON.stringify(run.messages)).not.toContain("MARCADOR_");
    expect(await run.executor("list_case_documents",{})).toMatchObject({total:1,documents:[{document_id:"ok"}]});
    expect(await run.executor("read_document_pages",{document_id:"internal"})).toHaveProperty("error");
    expect(await run.executor("read_document_pages",{document_id:"foreign"})).toHaveProperty("error");
  });
  it("recusa seleção com IDs de outro caso antes de consultar o provedor",async()=>{
    await expect(prepareRagRun({supabase:supabase(),userId:"a",organizationId:"org",data:input(["foreign"])}))
      .rejects.toThrow(/seleção/);
    expect(mocks.embed).not.toHaveBeenCalled();
  });
});


describe("Contexto documental por processo (fixture sintética, sem inferência)", () => {
  const inputs = [
    { id: "case-a", doc: "doc-a", filename: "QA-A.pdf", page: 2, folio: 14,
      content: "Caso A. Março R$ 100,00. Abril R$ 300,00. FIM_FONTE_A",
      marker: "FIM_FONTE_A", wrong: "FIM_FONTE_B", history: "HISTORICO_APENAS_A" },
    { id: "case-b", doc: "doc-b", filename: "QA-B.pdf", page: 4, folio: 38,
      content: "Caso B. Março R$ 700,00. Abril R$ 200,00. FIM_FONTE_B",
      marker: "FIM_FONTE_B", wrong: "FIM_FONTE_A", history: "HISTORICO_APENAS_B" },
  ];
  const mixed = inputs.map((x) => ({
    id: "chunk-" + x.doc, document_id: x.doc, chunk_index: 0,
    content: x.content, source_kind: "text", page_start: x.page, page_end: x.page,
    section_title: null, metadata: { folio: x.folio, folio_verified: true },
    fts_rank: 0.9, vector_similarity: 0.9,
  }));
  function dbFor(x: typeof inputs[number]) {
    const rpc = vi.fn(async (_fn: string, _args: Record<string,unknown>) => ({data: mixed, error: null}));
    const calls: { table: string; method: string; args: unknown[] }[] = [];
    const from = vi.fn((table: string) => {
      const q: Record<string, unknown> = {};
      for (const method of ["select","eq","in","order","limit","textSearch","ilike","gte","lte","or","neq"]) {
        q[method] = (...args: unknown[]) => { calls.push({table,method,args}); return q; };
      }
      q.maybeSingle = async () => ({data:{id:x.id,title:"Escritório fictício: "+x.id,description:"",summary:""},error:null});
      const rows = table === "documents" ? [{id:x.doc,filename:x.filename,processing_status:"ready",
        updated_at:"2027-01-01T00:00:00Z",document_chunks:[{id:"chunk-"+x.doc,count:1}],
        page_offset:0,page_count:5,part_index:null,part_count:null}] : table === "document_chunks" ? mixed : [];
      q.then = (resolve: (v: unknown) => unknown) => Promise.resolve({data:rows,error:null}).then(resolve);
      return q;
    });
    return { rpc,from,calls };
  }
  it("mantém o documento e a página do caso mesmo quando o índice devolve ambos os casos", async () => {
    for (const x of [inputs[0],inputs[1],inputs[0]]) {
      // Simula a troca de processo e novo carregamento da camada de RAG, não o navegador.
      const db = dbFor(x);
      const run = await prepareRagRun({supabase:db,userId:"qa-user",organizationId:"qa-office",
        data:{case_id:x.id,question:"Qual mês teve o maior valor?",model_tier:"fast",selected_doc_ids:[x.doc]}});
      expect(run.citations.map(c=>({id:c.document_id,page:c.page,filename:c.filename})))
        .toEqual([{id:x.doc,page:x.page,filename:x.filename}]);
      expect(run.contextBlock).toContain(x.marker);
      expect(run.contextBlock).not.toContain(x.wrong);
      expect(db.rpc.mock.calls[0][1]).toMatchObject({filter_organization_id:"qa-office",
        filter_case_id:x.id,filter_doc_ids:[x.doc]});
      expect(db.calls).toContainEqual({table:"documents",method:"eq",args:["case_id",x.id]});
      expect(db.calls).toContainEqual({table:"documents",method:"eq",args:["organization_id","qa-office"]});
      expect(await run.executor("read_document_pages",{document_id:x.doc,page_from:x.page,page_to:x.page}))
        .not.toHaveProperty("error");
    }
  });
  it("preserva contexto do caso nas perguntas de seguimento e não introduz fonte de maio",async()=>{
    for (const x of inputs) {
      const db = dbFor(x);
      mocks.book.mockResolvedValueOnce({revision:1,items:[],internal:[],seen:{},by:"",at:"",event:""});
      const run=await prepareRagRun({supabase:db,userId:"qa-user",organizationId:"qa-office",
        data:{case_id:x.id,question:"Quanto menor foi o outro mês?",model_tier:"fast",
          history:[{role:"assistant",content:x.history}]}});
      expect(JSON.stringify(run.messages)).toContain(x.history);
      expect(run.contextBlock).toContain(x.marker);
      expect(run.contextBlock).not.toContain(x.wrong);
      expect(run.contextBlock).not.toMatch(/Maio R\$/);
      // Sem geração de modelo: este teste certifica somente a entrada documental e o histórico fornecido.
    }
  });
});
