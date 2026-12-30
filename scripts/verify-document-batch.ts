/**
 * Finalização de um lote privado já extraído e conferido pelo operador.
 * Executar apenas no servidor, com caseId e runId explícitos. Não expõe rota
 * HTTP, não aceita documentos externos e não altera o acesso dos usuários.
 */
import { supabaseAdmin as db } from "../src/integrations/supabase/client.server";
import { runWithUsageContext } from "../src/lib/ai-usage.server";
import { embedTexts } from "../src/lib/ai.server";
import { prepareRagRun, persistChatTurn } from "../src/lib/chat-rag.server";
import { legalChatWithTools } from "../src/lib/legal-ai.server";
import { splitSources, stripInvalidRefs } from "../src/lib/rag/citations";
import { contentHash } from "../src/lib/rag/chunking";
import { verifiedFolio } from "../src/lib/rag/provenance";
import { EMBEDDING_MODEL } from "../src/lib/rag/index-document.server";

const [caseId, runId, mode, questionsJson = "[]", rotationsJson = "{}"] = process.argv.slice(2);
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

async function main() {
  check(
    caseId && /^[a-f0-9-]{36}$/.test(caseId) && /^batch-[a-f0-9]{19}$/.test(runId),
    "Identificação inválida",
  );
  check(
    ["inspect", "index", "test", "all", "recover"].includes(mode),
    "Selecione inspect, index, test, recover ou all",
  );
  const questions = JSON.parse(questionsJson) as string[];
  const testing = ["test", "all"].includes(mode);
  check(
    !testing ||
      (Array.isArray(questions) &&
        questions.length > 0 &&
        questions.length <= 5 &&
        questions.every((q) => typeof q === "string" && q.length < 640)),
    "Perguntas inválidas",
  );
  const { data: c, error } = await db
    .from("cases")
    .select("id,organization_id,created_by_user_id")
    .eq("id", caseId)
    .single();
  check(c && !error, "Caso indisponível");
  const userId = c.created_by_user_id,
    organizationId = c.organization_id;
  const permission = { _organization_id: organizationId, _user_id: userId };
  async function authorize() {
    const rights = await Promise.all([
      db.rpc("is_org_member", permission),
      db.rpc("user_can_access_case", { _case_id: caseId, _user_id: userId }),
      db.rpc("org_can_use_ai", { _organization_id: organizationId }),
      db.rpc("has_org_permission", { ...permission, _permission: "ai.use" }),
    ]);
    check(
      rights.every((r) => !r.error && r.data === true),
      "Acesso ou IA indisponível",
    );
  }
  await authorize();
  const { data: jobs, error: je } = await db
    .from("document_index_jobs")
    .select("id,document_id,progress,status")
    .eq("organization_id", organizationId)
    .eq("case_id", caseId)
    .eq("requested_by_user_id", userId)
    .eq("progress->>index_run_id", runId);
  check(!je && jobs?.length, "Lote ausente");
  const { data: docs, error: de } = await db
    .from("documents")
    .select("id,page_offset,page_count,part_index,part_count,split_group_id")
    .eq("organization_id", organizationId)
    .eq("case_id", caseId)
    .eq("created_by_user_id", userId)
    .in(
      "id",
      jobs.map((j) => j.document_id),
    )
    .order("part_index");
  check(
    !de && docs && docs.length === jobs.length && docs.length === docs[0].part_count,
    "Lote incompleto",
  );
  let end = 0;
  const batches = await Promise.all(
    docs.map(async (doc, i) => {
      check(
        doc.part_index === i + 1 &&
          doc.page_count &&
          doc.page_offset === end &&
          doc.split_group_id === docs[0].split_group_id,
        "Faixa de páginas inconsistente",
      );
      end += doc.page_count;
      const job = jobs.find((j) => j.document_id === doc.id)!;
      const progress = job.progress as Record<string, unknown>;
      check(
        ["paused", "done"].includes(job.status) && progress.part_sha256 && progress.batch_size,
        "Lote não reservado",
      );
      const { data: chunks, error } = await db
        .from("document_chunks")
        .select(
          "id,document_id,case_id,organization_id,created_by_user_id,chunk_index,content,source_kind,page_start,page_end,metadata,content_hash,token_count,parser_version,chunking_version,embedding_model",
        )
        .eq("document_id", doc.id)
        .eq("organization_id", organizationId)
        .eq("case_id", caseId)
        .eq("created_by_user_id", userId)
        .eq("metadata->>index_run_id", runId)
        .order("chunk_index");
      check(
        !error &&
          chunks &&
          (chunks.length === progress.batch_size ||
            (mode === "recover" &&
              chunks.length > Number(progress.batch_size) &&
              chunks
                .slice(Number(progress.batch_size))
                .every((k) => (k.metadata as { recovered?: boolean })?.recovered))),
        "Índice incompleto na parte " + doc.part_index,
      );
      for (const [k, row] of chunks.entries()) {
        check(
          row.chunk_index === k &&
            row.page_start &&
            row.page_start === row.page_end &&
            row.page_start > doc.page_offset &&
            row.page_start <= doc.page_offset + doc.page_count &&
            contentHash(row.content) === row.content_hash &&
            verifiedFolio(row.metadata),
          "Trecho divergente na parte " + doc.part_index,
        );
      }
      const pages = new Set(chunks.map((k) => k.page_start));
      const missing = Array.from(
        { length: doc.page_count },
        (_, i) => i + doc.page_offset + 1,
      ).filter(
        (p) =>
          !pages.has(p) &&
          !(Array.isArray(progress.blank_pages) && progress.blank_pages.includes(p)),
      );
      return { doc, job, chunks, progress, missing };
    }),
  );
  const all = batches.flatMap((b) => b.chunks);
  const pending = all.filter((k) => !k.embedding_model);
  const size = pending.reduce((s, k) => s + k.content.length, 0);
  console.log(
    "INSPECT",
    JSON.stringify({
      parts: batches.length,
      pages: end,
      gaps: batches.flatMap((b) => b.missing).length,
      chunks: all.length,
      pending: pending.length,
      chars: size,
    }),
  );
  if (mode === "inspect") return;
  if (mode === "recover") {
    const { recoverPages } = await import("./recover-pages");
    const blankList = JSON.parse(questionsJson) as number[];
    const gaps = new Set(batches.flatMap((b) => b.missing));
    check(
      !pending.length &&
        gaps.size <= 120 &&
        Array.isArray(blankList) &&
        blankList.length <= 6 &&
        blankList.every((p) => Number.isInteger(p) && p > 0 && p <= end),
      "Escopo de recuperação inválido",
    );
    // Um lote pequeno de pendências tende a conter digitalizações densas.
    // Isolar as páginas evita que o tempo limite invalide a transcrição vizinha.
    const budget = {
      calls: Math.min(48, gaps.size),
      batchSize: gaps.size <= 18 ? 1 : 3,
      end: Date.now() + 12 * 60_000,
    };
    const queue = batches.filter((b) => b.missing.length > 0);
    const blanks = new Set(blankList);
    const turns = new Map<number, number>();
    for (const [position, angle] of Object.entries(JSON.parse(rotationsJson))) {
      check(
        gaps.has(Number(position)) && typeof angle === "number" && [90, 180, 270].includes(angle),
        "Rotação fora das páginas pendentes",
      );
      turns.set(Number(position), angle as number);
    }
    const worker = async () => {
      while (queue.length && Date.now() < budget.end) {
        const b = queue.shift()!;
        check(b.job.status === "done", "Leitura ainda em andamento");
        await runWithUsageContext({ caseId, organizationId, userId, feature: "ocr_pdf" }, () =>
          recoverPages({
            org: organizationId,
            user: userId,
            caseId,
            run: runId,
            docId: b.doc.id,
            jobId: b.job.id,
            start: b.doc.page_offset!,
            size: b.doc.page_count!,
            first: b.chunks.length,
            progress: b.progress,
            missing: b.missing,
            blanks,
            turns,
            authorize,
            budget,
          }),
        );
      }
    };
    await Promise.all([worker(), worker()]);
    return;
  }
  check(size <= 13_000_000 && pending.length <= 11000, "Acima do limite de execução");
  const ctx = { caseId, organizationId, userId };
  if (mode === "all" || mode === "index") {
    // Só preencher vetores ausentes do lote, sem reler ou reenviar PDFs.
    const queue = pending.slice();
    let written = 0,
      stop = false;
    async function fill() {
      while (queue.length && !stop) {
        const rows = queue.splice(0, 72);
        try {
          let vectors: number[][] = [];
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              vectors = await runWithUsageContext({ ...ctx, feature: "embeddings" }, () =>
                embedTexts(rows.map((k) => k.content)),
              );
              break;
            } catch (err) {
              if (attempt === 2 || !/Embeddings falhou \((429|502|503|504)\)/.test(String(err)))
                throw err;
              await new Promise((resolve) => setTimeout(resolve, 5000 * (attempt + 1)));
            }
          }
          check(
            vectors.length === rows.length &&
              vectors.every((v) => Array.isArray(v) && v.length === 1536),
            "Resposta incompleta na geração de vetores",
          );
          const saved = rows.map((row, i) => ({
            ...row,
            embedding_model: EMBEDDING_MODEL,
            embedding: JSON.stringify(vectors[i]),
          }));
          for (let i = 0; i < saved.length; i += 36) {
            const { error } = await db
              .from("document_chunks")
              .upsert(saved.slice(i, i + 36), { onConflict: "id" });
            check(!error, "Falha ao salvar lote " + (error?.code ?? ""));
          }
          written += rows.length;
          if (written % 720 === 0) console.log("EMBEDDED", written);
        } catch (e) {
          stop = true;
          throw e;
        }
      }
    }
    await Promise.all([fill(), fill()]);
    for (const { doc, job, progress, chunks, missing } of batches) {
      const { count, error } = await db
        .from("document_chunks")
        .select("id", { head: true, count: "exact" })
        .eq("document_id", doc.id)
        .eq("organization_id", organizationId)
        .eq("case_id", caseId)
        .eq("metadata->>index_run_id", runId)
        .eq("embedding_model", EMBEDDING_MODEL)
        .not("embedding", "is", null);
      check(!error && count === chunks.length, "Contagem final de vetores divergente");
      const status = missing.length
        ? "partial: " +
          (doc.page_count! - missing.length) +
          " de " +
          doc.page_count +
          " páginas com texto. Sem texto confirmado na posição " +
          missing.join(", ") +
          " do PDF original."
        : "ready";
      if (job.status !== "done") {
        const { data: changed, error: write } = await db
          .from("document_index_jobs")
          .update({
            status: "done",
            finished_at: new Date().toISOString(),
            locked_at: null,
            locked_by: null,
            heartbeat_at: null,
            progress: {
              ...progress,
              stage: "done",
              percent: 100,
              pages_done: doc.page_count,
              unread_pages: missing,
            } as never,
          })
          .eq("id", job.id)
          .eq("status", "paused")
          .eq("progress->>index_run_id", runId)
          .select("id")
          .single();
        check(changed && !write, "O estado da fila mudou");
      }
      const { error: docError } = await db
        .from("documents")
        .update({
          processing_status: status,
          extracted_text: chunks
            .map((x) => x.content)
            .join("\n\n")
            .slice(0, 200000),
        })
        .eq("id", doc.id)
        .eq("case_id", caseId)
        .eq("organization_id", organizationId);
      check(!docError, "Não foi possível concluir a parte " + doc.part_index);
    }
    console.log("INDEXED", written);
  } else
    check(!pending.length && jobs.every((j) => j.status === "done"), "Finalize o lote primeiro");
  if (!testing) return;
  await authorize();
  // Uma conversa privada e identificada, sem ferramentas externas ou de escrita.
  const title = "Conferência das fontes · " + runId.slice(-6);
  const base = {
    case_id: caseId,
    created_by_user_id: userId,
    organization_id: organizationId,
    title,
  };
  const existing = await db.from("ai_chat_threads").select("id").match(base).maybeSingle();
  check(!existing.error, "Não foi possível conferir a conversa");
  const thread =
    existing.data ?? (await db.from("ai_chat_threads").insert(base).select("id").single()).data;
  check(thread, "Não foi possível iniciar conversa");
  const threadId = thread.id;
  console.log("THREAD", threadId);
  const prev = await db
    .from("ai_chat_messages")
    .select("content")
    .eq("thread_id", threadId)
    .eq("role", "user");
  check(!prev.error, "Histórico indisponível");
  for (const question of questions) {
    if (prev.data?.some((m) => m.content === question)) continue;
    await runWithUsageContext({ ...ctx, threadId, feature: "legal_chat" }, async () => {
      const run = await prepareRagRun({
        supabase: db,
        userId,
        organizationId,
        data: {
          case_id: caseId,
          thread_id: threadId,
          selected_doc_ids: docs.map((d) => d.id),
          model_tier: "fast",
          question,
        },
      });
      check(
        run.citations.length && run.citations.every((s) => s.page_in_part && s.folio),
        "Fonte sem página verificada",
      );
      const result = await legalChatWithTools(
        run.messages,
        [],
        async () => ({ error: "Somente leitura" }),
        { depth: run.tier, maxSteps: 1, feature: "legal_chat" },
      );
      check(
        result.content.trim() && !splitSources(result.content, run.citations).invalid_refs.length,
        "Referência inválida na resposta",
      );
      const answer = stripInvalidRefs(result.content, run.citations);
      await persistChatTurn({
        supabase: db,
        userId,
        organizationId,
        threadId,
        question,
        tier: run.tier,
        content: answer,
        toolSteps: [],
        citations: run.citations,
      });
      const refs = new Set(splitSources(answer, run.citations).cited_sources.map((s) => s.ref));
      console.log(
        "SOURCES",
        run.citations.filter((s) => refs.has(s.ref)).map((s) => s.folio),
      );
    });
  }
}
main().catch((e) => {
  // Nunca emitir documentos, trechos, dados de autenticação ou respostas do gateway no log.
  const msg = String(e?.message ?? "Falha");
  const code = String(e?.cause?.code ?? "");
  console.error(
    "BATCH_STOP",
    msg.split(":")[0].slice(0, 95),
    /^[A-Z0-9]{5,10}$/.test(code) ? code : "",
  );
  process.exitCode = 1;
});
