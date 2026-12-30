// Operação de manutenção no servidor. Não expõe rota, chaves ou conteúdo.
// Só acrescenta fontes ausentes de um lote previamente conferido e terminado.
import { createHash } from "node:crypto";
import { PDFDocument, degrees } from "pdf-lib";
import { openPdfBytes } from "../src/lib/rag/pdf-range.server";
import { structuredChunk } from "../src/lib/rag/chunking";
import { ocrPdfPages } from "../src/lib/rag/ocr.server";
import { embedTexts } from "../src/lib/ai.server";
import { EMBEDDING_MODEL } from "../src/lib/rag/index-document.server";
import { supabaseAdmin as db } from "../src/integrations/supabase/client.server";

export async function recoverPages(opts: {
  org: string;
  user: string;
  caseId: string;
  run: string;
  docId: string;
  jobId: string;
  start: number;
  size: number;
  first: number;
  progress: Record<string, unknown>;
  missing: number[];
  blanks: Set<number>;
  turns: Map<number, number>;
  authorize: () => Promise<void>;
  budget: { calls: number; end: number; batchSize: number };
}) {
  const {
    org,
    user,
    caseId,
    run,
    docId,
    jobId,
    start,
    size,
    first,
    progress,
    missing,
    blanks,
    budget,
  } = opts;
  if (!missing.length) return;
  await opts.authorize();
  const scope = { organization_id: org, case_id: caseId };
  const docScope = { ...scope, id: docId, created_by_user_id: user };
  const { data: doc, error } = await db
    .from("documents")
    .select("storage_path,processing_status,updated_at")
    .match(docScope)
    .single();
  if (error || !doc?.storage_path || !doc.processing_status.startsWith("partial:"))
    throw Error("Estado do documento mudou");
  const file = await db.storage.from("documents").download(doc.storage_path);
  if (!file.data || file.error) throw Error("Falha na leitura da parte");
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  const raw = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  raw.setCreationDate(new Date(0));
  raw.setModificationDate(new Date(0));
  const sha = createHash("sha256")
    .update(await raw.save({ useObjectStreams: false }))
    .digest("hex");
  if (sha !== progress.part_sha256 || raw.getPageCount() !== size) throw Error("PDF divergente");
  const pdf = await openPdfBytes(bytes.slice());
  const found = new Map<number, { content: string; kind: "text" | "vision" }>();
  const folios = new Map<number, number>();
  const images: number[] = [],
    empty: number[] = [];
  try {
    for (const p of missing) {
      const local = p - start;
      const info = await pdf.pageInfo(local);
      if (!info.folio) continue;
      folios.set(p, info.folio);
      if (info.text.trim()) found.set(p, { kind: "text", content: info.text.trim() });
      else if (blanks.has(p)) empty.push(p);
      else images.push(local);
    }
  } finally {
    await pdf.destroy();
  }
  if (images.length && budget.calls > 0) {
    const pages = images.slice(0, budget.calls * budget.batchSize);
    budget.calls -= Math.ceil(pages.length / budget.batchSize);
    // A correção de orientação existe somente no recorte enviado à leitura.
    // O hash, o carimbo original e o objeto guardado permanecem inalterados.
    let rotated = false;
    for (const local of pages) {
      const turn = opts.turns.get(start + local);
      if (!turn) continue;
      const page = raw.getPage(local - 1);
      page.setRotation(degrees((page.getRotation().angle + turn) % 360));
      rotated = true;
    }
    const out = await ocrPdfPages({
      bytes: rotated ? await raw.save() : bytes,
      extendedTimeout: rotated,
      filename: "recorte.pdf",
      pages,
      batchSize: budget.batchSize,
      deadlineAt: budget.end,
      allowEscalation: false,
    });
    for (const b of out.blocks) {
      const p = start + b.page!;
      if (
        !folios.has(p) ||
        !pages.includes(b.page!) ||
        !b.content.replace(/\[ilegível\]/gi, "").match(/[\p{L}\d]{2,}/u)
      )
        continue;
      found.set(p, { kind: "vision", content: b.content });
    }
  }
  const chunks = [...found]
    .sort((a, b) => a[0] - b[0])
    .flatMap(([page, row]) => structuredChunk([{ page, ...row }]));
  if (chunks.length > 300) throw Error("Tamanho de lote inesperado");
  const vectors: number[][] = [];
  for (let i = 0; i < chunks.length; i += 48) {
    vectors.push(...(await embedTexts(chunks.slice(i, i + 48).map((x) => x.content))));
  }
  if (vectors.length !== chunks.length || vectors.some((x) => x.length !== 1536))
    throw Error("Vetores incompletos");
  const rows = chunks.map((c, i) => ({
    ...c,
    ...scope,
    document_id: docId,
    created_by_user_id: user,
    chunk_index: first + i,
    parser_version: "page-v3",
    embedding_model: EMBEDDING_MODEL,
    embedding: vectors[i] as unknown as string,
    metadata: {
      format: "pdf",
      block_kind: c.source_kind,
      method: c.source_kind === "text" ? "native" : "ocr",
      folio_verified: true,
      folio: folios.get(c.page_start!)!,
      folio_source: "pdf_stamp",
      index_run_id: run,
      recovered: true,
      ocr_rotation: opts.turns.get(c.page_start!) ?? 0,
    },
  }));
  await opts.authorize();
  const check = await db
    .from("document_chunks")
    .select("id", { head: true, count: "exact" })
    .match({ ...scope, document_id: docId });
  if (check.error || check.count !== first) throw Error("Índice alterado");
  const jobScope = {
    ...scope,
    id: jobId,
    document_id: docId,
    status: "done" as const,
    requested_by_user_id: user,
  };
  const job = await db
    .from("document_index_jobs")
    .select("updated_at")
    .match(jobScope)
    .eq("progress->>index_run_id", run)
    .single();
  if (job.error || !job.data) throw Error("Fila alterada");
  if (rows.length) {
    const saved = await db.from("document_chunks").insert(rows);
    if (saved.error) throw Error("Falha de persistência " + saved.error.code);
  }
  const verified = await db
    .from("document_chunks")
    .select("page_start")
    .match({ ...scope, document_id: docId })
    .eq("metadata->>index_run_id", run)
    .not("embedding", "is", null);
  if (verified.error || verified.data.length !== first + rows.length)
    throw Error("Contagem de trechos divergente");
  const indexed = new Set(verified.data.map((c) => c.page_start));
  const prior = Array.isArray(progress.blank_pages)
    ? progress.blank_pages.filter((n) => Number.isInteger(n) && n > start && n <= start + size)
    : [];
  const blank = [...new Set([...prior, ...empty])].filter((n) => !indexed.has(n));
  const left = Array.from({ length: size }, (_, i) => start + i + 1).filter(
    (n) => !indexed.has(n) && !blank.includes(n),
  );
  const updated = await db
    .from("document_index_jobs")
    .update({
      progress: {
        ...progress,
        batch_size: verified.data.length,
        unread_pages: left,
        blank_pages: blank,
        recovered_chunks: Number(progress.recovered_chunks ?? 0) + rows.length,
      } as never,
    })
    .match(jobScope)
    .eq("updated_at", job.data.updated_at)
    .select("id")
    .single();
  if (updated.error) throw Error("Registro da fila mudou");
  const status = left.length
    ? "partial: " +
      indexed.size +
      " de " +
      size +
      " páginas com texto. Sem texto confirmado na posição " +
      left.join(", ") +
      " do PDF original."
    : "ready";
  const changed = await db
    .from("documents")
    .update({ processing_status: status, updated_at: new Date().toISOString() })
    .match(docScope)
    .eq("updated_at", doc.updated_at)
    .select("id")
    .single();
  if (changed.error) throw Error("Documento alterado");
  console.log("COBERTURA", start + 1, indexed.size, blank.length, left.length);
}
