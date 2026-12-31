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
