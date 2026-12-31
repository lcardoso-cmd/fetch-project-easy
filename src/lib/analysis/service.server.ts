import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { base, commitBook, latest } from "./vault.server";
import {
  evolve,
  matchImpact,
  ranges,
  words,
  type Doc,
  type Action,
  type Source,
  type Book,
} from "./core";
import { verifiedFolio, pageWithinFile } from "../rag/provenance";
import { assertFinalExportReady } from "./deliverables";
type Ctx = { supabase: SupabaseClient<Database>; organizationId: string; userId: string };
export async function access(c: Ctx, id: string, write = false) {
  const { supabase: db, organizationId: org, userId: user } = c;
  const [visible, permission] = await Promise.all([
    db.from("cases").select("id").eq("organization_id", org).eq("id", id).maybeSingle(),
    db.rpc("user_can_edit_case", { _case_id: id, _user_id: user }),
  ]);
  const editor = permission.data === true && !permission.error;
  if (visible.error || !visible.data || (write && !editor))
    throw Error("Acesso não autorizado para esta operação.");
  return { root: base(org, id), editor };
}
async function inventory(c: Ctx, id: string) {
  const docs: Doc[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await c.supabase
      .from("documents")
      .select(
        "id,filename,content_hash,page_count,page_offset,created_at,updated_at,processing_status,document_chunks(count)",
      )
      .eq("organization_id", c.organizationId)
      .eq("case_id", id)
      .eq("is_split_root", false)
      .order("created_at", { ascending: false })
      .order("id")
      .range(start, start + 499);
    if (error) throw Error("Não foi possível conferir o inventário.");
    for (const d of data)
      docs.push({
        id: d.id,
        name: d.filename,
        pages: d.page_count,
        offset: d.page_offset,
        hash: d.content_hash,
        status: d.processing_status,
        created: d.created_at,
        count: d.document_chunks[0]?.count ?? 0,
        version: d.updated_at + "_" + (d.document_chunks[0]?.count ?? 0),
      });
    if (data.length < 500) return docs;
  }
}
function chunks(c: Ctx, id: string) {
  return c.supabase
    .from("document_chunks")
    .select(
      "id,document_id,page_start,page_end,sheet_name,row_start,row_end,metadata,content,chunk_index",
    )
    .eq("case_id", id)
    .eq("organization_id", c.organizationId);
}
type Chunk = Awaited<ReturnType<typeof chunks>>["data"] extends (infer T)[] | null ? T : never;
function source(d: Pick<Doc, "id" | "name" | "offset" | "pages">, r: Chunk): Source {
  return {
    id: r.id,
    document: d.id,
    name: d.name,
    page: r.page_start,
    local: pageWithinFile(r.page_start, d.offset, d.pages),
    folio: verifiedFolio(r.metadata),
    place: r.sheet_name
      ? [r.sheet_name, r.row_start ? "linhas " + r.row_start + "–" + r.row_end : ""].join(" ")
      : r.page_end && r.page_start && r.page_end > r.page_start
        ? "até p. " + r.page_end
        : "",
    text: r.content.slice(0, 4200) + (r.content.length > 4200 ? "…" : ""),
  };
}
async function resolve(c: Ctx, id: string, docs: Doc[], ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await chunks(c, id).in("id", ids);
  if (error || data.length !== ids.length)
    throw Error("Fonte removida ou reindexada. Selecione o trecho novamente.");
  return data.map((r) => {
    const d = docs.find((t) => t.id === r.document_id);
    if (!d) throw Error("Documento não localizado.");
    return source(d, r);
  });
}
export async function loadBoard(c: Ctx, id: string, rev?: number) {
  const { root, editor } = await access(c, id);
  const [book, docs, qs] = await Promise.all([
    latest(root, rev),
    inventory(c, id),
    c.supabase
      .from("case_quesitos")
      .select("id,source,number,question,answer")
      .eq("organization_id", c.organizationId)
      .eq("case_id", id)
      .order("number"),
  ]);
  if (qs.error) throw Error("Não foi possível conferir os quesitos.");
  return { editor, user: c.userId, book, docs, questions: qs.data };
}
// O relatório conferido é uma nova leitura do estado persistido, nunca do cache da tela.
export async function verifyFinalBoard(c: Ctx, id: string, revision: number) {
  const { book, docs } = await loadBoard(c, id);
  const changed = "O acervo ou a revisão mudou. Atualize a análise e confira novamente.";
  if (book.revision !== revision) throw Error(changed);
  assertFinalExportReady(book, docs);
  const evidence = book.items.flatMap((i) => i.sources);
  const ids = [...new Set(evidence.map((s) => s.id))];
  const current = new Map<string, Source>();
  try {
    for (let start = 0; start < ids.length; start += 80)
      for (const s of await resolve(c, id, docs, ids.slice(start, start + 80)))
        current.set(s.id, s);
  } catch {
    throw Error("Uma fonte não está mais disponível. Revise o item antes de emitir.");
  }
  if (
    evidence.some((s) => {
      const t = current.get(s.id);
      return !t || !sameEvidence(s, t);
    })
  )
    throw Error("Uma fonte foi alterada. Revise o item antes de emitir.");
  // Evita retornar como conferido um quadro alterado durante a consulta das fontes.
  const [after, docsAfter] = await Promise.all([
    latest(base(c.organizationId, id)),
    inventory(c, id),
  ]);
  const signature = (list: Doc[]) =>
    list
      .map((d) => d.id + ":" + d.version + ":" + d.status)
      .sort()
      .join("|");
  if (after.revision !== revision || signature(docs) !== signature(docsAfter)) throw Error(changed);
  assertFinalExportReady(after, docsAfter);
  return { book: after, docs: docsAfter };
}

export async function writeBoard(c: Ctx, id: string, revision: number, a: Action) {
  const { root } = await access(c, id, true);
  const [book, docs] = await Promise.all([latest(root), inventory(c, id)]);
  if (revision !== book.revision)
    throw Error("Outra versão foi salva. Atualize o quadro antes de editar.");
  const item =
    a.type === "save" || a.type === "restore"
      ? a.item
      : a.type === "review"
        ? book.items.find((t) => t.id === a.id)
        : null;
  if (item?.questionId) {
    const q = await c.supabase
      .from("case_quesitos")
      .select("id")
      .eq("case_id", id)
      .eq("organization_id", c.organizationId)
      .eq("id", item.questionId)
      .maybeSingle();
    if (!q.data) throw Error("Quesito indisponível.");
  }
  const sources = item ? await resolve(c, id, docs, [...item.refs, ...item.counter]) : [];
  if (
    a.type === "review" &&
    a.decision === "Aprovado" &&
    book.items
      .find((t) => t.id === a.id)
      ?.sources.some((t) => !sources.some((s) => sameEvidence(t, s)))
  )
    throw Error("Uma fonte foi alterada. Revise o item antes de aprovar.");
  const next = evolve(book, a, c.userId, docs, sources);
  await commitBook(root, next);
  return next;
}
export async function findSources(
  c: Ctx,
  id: string,
  document: string,
  term: string,
  page?: number,
  start = 0,
) {
  const { root } = await access(c, id);
  const [book, docs] = await Promise.all([latest(root), inventory(c, id)]);
  const allowed = docs.filter(
    (d) => !book.internal.includes(d.id) && (!document || d.id === document),
  );
  if (!allowed.length) return [];
  let q = chunks(c, id);
  if (document) q = q.eq("document_id", document);
  else if (book.internal.length)
    q = q.not("document_id", "in", "(" + book.internal.join(",") + ")");
  if (term) q = q.ilike("content", "%" + term.replace(/[\\%_]/g, "\\$&") + "%");
  if (page) q = q.lte("page_start", page).gte("page_end", page);
  const { data, error } = await q
    .order("document_id")
    .order("chunk_index")
    .range(start, start + 19);
  if (error) throw Error("Não foi possível pesquisar os trechos.");
  return data.flatMap((r) => {
    const d = allowed.find((t) => t.id === r.document_id);
    return d ? [source(d, r)] : [];
  });
}
export async function inspect(c: Ctx, id: string, document: string, start: number) {
  const { root } = await access(c, id);
  const [book, docs] = await Promise.all([latest(root), inventory(c, id)]);
  const d = docs.find((x) => x.id === document);
  if (!d || book.internal.includes(document)) throw Error("Arquivo fora do acervo selecionado.");
  const terms = new Set<string>(),
    pages = new Set<number>();
  const wanted = new Set(
    book.items.flatMap((i) =>
      words(
        [i.title, i.person, i.position, i.conclusion, ...i.payments.map((p) => p.ref)].join(" "),
      ),
    ),
  );
  const clues: Source[] = [];
  let count = 0;
  for (let offset = start; offset < start + 2000; offset += 250) {
    const { data, error } = await chunks(c, id)
      .eq("document_id", document)
      .order("chunk_index")
      .order("id")
      .range(offset, offset + 249);
    if (error) throw Error("Falha ao verificar o índice.");
    for (const r of data) {
      count++;
      if (r.page_start && r.content.trim())
        for (
          let p = r.page_start;
          p <= Math.min(r.page_end ?? r.page_start, r.page_start + 1000);
          p++
        )
          pages.add(p);
      if (wanted.size) for (const w of words(r.content)) if (wanted.has(w)) terms.add(w);
      if (
        clues.length < 12 &&
        /quesito\s*(?:n[ºo.]?\s*)?\d|r\$\s*[\d.]|depoimento|requer(?:imento)?\b|conclu[íi]mos|julgo\b/i.test(
          r.content,
        )
      )
        clues.push(source(d, r));
    }
    if (data.length < 250) break;
  }
  const covered = [...pages].sort((a, b) => a - b);
  const missing: number[] = [];
  if (!start && count === d.count && d.pages && d.pages < 100000)
    for (let p = 1; p <= d.pages; p++) if (!pages.has(p + d.offset)) missing.push(p + d.offset);
  return {
    version: d.version,
    revision: book.revision,
    terms: [...terms],
    covered: ranges(covered),
    missing: ranges(missing),
    count,
    pages: covered.length,
    clues,
    more: start + count < d.count && count > 0,
    hits: matchImpact(book.items, terms, d.id),
  };
}
// A aprovação é associada ao trecho e à localização exatos. Reindexação,
// substituição ou alteração da numeração não pode reaproveitar automaticamente a revisão.
export function sameEvidence(saved: Source, current: Source) {
  return (
    saved.id === current.id &&
    saved.document === current.document &&
    saved.name === current.name &&
    saved.page === current.page &&
    saved.local === current.local &&
    saved.folio === current.folio &&
    saved.place === current.place &&
    saved.text === current.text
  );
}
function memoryCandidates(book: Book, active: string[]) {
  const allowed = new Set(active);
  return book.items
    .filter(
      (i) =>
        i.review?.decision === "Aprovado" &&
        i.sources.length &&
        i.sources.every((s) => allowed.has(s.document) && !book.internal.includes(s.document)),
    )
    .slice(0, 24);
}
export function agentMemory(book: Book, active: string[], verified: Source[]) {
  const current = new Map(verified.map((s) => [s.id, s]));
  return memoryCandidates(book, active)
    .filter((i) =>
      i.sources.every((s) => {
        const t = current.get(s.id);
        return !!t && sameEvidence(s, t);
      }),
    )
    .map((i) => ({
      tipo: i.kind,
      assunto: i.title,
      data: i.date,
      conclusao: i.conclusion.slice(0, 550),
      fontes: i.sources.map((s) => s.name).slice(0, 3),
    }));
}

// Somente notas aprovadas que ainda possuem fontes idênticas no índice atual.
// As consultas são RLS, organização, caso e documento; em falha, sem memória.
export async function verifiedAgentMemory(c: Ctx, id: string, book: Book, active: string[]) {
  const candidates = memoryCandidates(book, active);
  if (!candidates.length) return [];
  const saved = candidates.flatMap((i) => i.sources);
  const docIds = [...new Set(saved.map((s) => s.document))];
  const sourceIds = [...new Set(saved.map((s) => s.id))];
  const currentDocs = new Map<string, Pick<Doc, "id" | "name" | "offset" | "pages">>();
  const verified: Source[] = [];
  // Evita URLs PostgREST excessivas em quadros com muitos vínculos.
  try {
    for (let start = 0; start < docIds.length; start += 80) {
      const batch = docIds.slice(start, start + 80);
      const { data, error } = await c.supabase
        .from("documents")
        .select("id,filename,page_offset,page_count")
        .eq("organization_id", c.organizationId)
        .eq("case_id", id)
        .in("id", batch);
      if (error) return [];
      for (const d of data ?? [])
        if (batch.includes(d.id))
          currentDocs.set(d.id, {
            id: d.id,
            name: d.filename,
            offset: d.page_offset,
            pages: d.page_count,
          });
    }
    for (let start = 0; start < sourceIds.length; start += 80) {
      const batch = sourceIds.slice(start, start + 80);
      const { data, error } = await chunks(c, id).in("id", batch);
      if (error) return [];
      for (const r of data ?? []) {
        const d = currentDocs.get(r.document_id);
        if (d && batch.includes(r.id)) verified.push(source(d, r));
      }
    }
  } catch {
    return [];
  }
  return agentMemory(book, active, verified);
}
