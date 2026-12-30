/**
 * Processador das filas de documentos.
 *
 * Desenho: o trabalho é acordado no momento em que é criado (nenhuma
 * verificação periódica do banco). Cada execução:
 *  - reserva um trabalho por vez com bloqueio no banco (um único processador
 *    por trabalho, mesmo com vários pedidos simultâneos);
 *  - respeita um teto de trabalhos e de tempo por execução;
 *  - registra o progresso em cada etapa, então repetir nunca refaz o que já
 *    terminou;
 *  - recupera trabalhos interrompidos (bloqueio vencido) na execução seguinte;
 *  - para tudo quando a IA responde falta de créditos ou bloqueio da conta.
 */

import { getWorkerExecutionContext } from "@/lib/request-context.server";

const WORKER_MAX_JOBS = 4;
/** Sinal interno de que o usuário cancelou a leitura deste documento. */
const CANCELLED_MARKER = "__job_cancelled__";
const WORKER_TIME_BUDGET_MS = 50_000;
const CONTINUATION_COOLDOWN_MS = 250;
/** Orçamento por rodada quando o processamento roda no servidor da requisição. */
const REQUEST_TIME_BUDGET_MS = 20_000;
/** Teto de rodadas encadeadas por gatilho (o cron continua depois disso). */
const MAX_CHAIN_DEPTH = 24;
const CHAIN_COOLDOWN_MS = 1_000;
/** Bloqueio considerado vencido: o trabalho volta a ser reservável. */
const STALE_RUNNING_MS = 300_000;


export interface WorkerRunResult {
  processed: number;
  intake: number;
  index: number;
  remaining: boolean;
  halted?: "ai_blocked";
}

interface WorkerRunOptions {
  maxJobs?: number;
  timeBudgetMs?: number;
  /** Documento solicitado explicitamente pelo usuário. É reservado antes da fila comum. */
  preferredDocumentId?: string;
  /** Profundidade da cadeia de continuações automáticas. */
  chainDepth?: number;
}


function workerId(): string {
  return `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isAiBlocked(err: unknown): boolean {
  const m = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return m.includes("402") || m.includes("403") || m.includes("créditos");
}

/** Traduz falhas técnicas de leitura para linguagem do usuário. */
export function friendlyIndexError(raw: string): string {
  const m = raw.toLowerCase();
  if (
    m.includes("native_text_verification_failed") ||
    m.includes("native_text_extraction_failed")
  ) {
    return "A camada textual do PDF não pôde ser confirmada. O OCR não foi acionado automaticamente para evitar uma leitura mais lenta e de menor fidelidade. Tente processar novamente.";
  }
  if (m.includes("range_size_mismatch")) return "O armazenamento retornou uma parte inconsistente do PDF. Tente novamente.";
  if (m.includes("memory limit") || m.includes("exceeded before eof")) {
    return "O arquivo é grande demais para ser lido de uma vez. Divida-o em partes menores e envie novamente.";
  }
  if (m.includes("grande demais") || m.includes("too large")) return raw;
  if (m.includes("file_missing")) return "O arquivo não foi encontrado no armazenamento.";
  if (m.includes("nenhum conteúdo indexável")) {
    return "Não foi encontrado texto legível neste documento.";
  }
  return raw;
}

/** Executa um lote limitado das duas filas. Nunca lança. */
export async function runDocumentQueues(opts: WorkerRunOptions = {}): Promise<WorkerRunResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { processIntakeDocument } = await import("@/lib/intake/intake.server");
  const { indexDocumentCore } = await import("@/lib/rag/index-document.server");
  const { runWithUsageContext } = await import("@/lib/ai-usage.server");

  const maxJobs = Math.max(1, Math.min(opts.maxJobs ?? WORKER_MAX_JOBS, 10));
  const deadline = Date.now() + Math.min(opts.timeBudgetMs ?? WORKER_TIME_BUDGET_MS, 55_000);
  const worker = workerId();

  let intakeDone = 0;
  let indexDone = 0;
  let halted: "ai_blocked" | undefined;

  for (let i = 0; i < maxJobs && Date.now() < deadline && !halted; i++) {
    // Uma solicitação explícita em "Processar agora" precede a fila comum.
    // Fora disso, a análise do "Novo caso" mantém a prioridade normal.
    let intake = null;
    if (!(i === 0 && opts.preferredDocumentId)) {
      const { data: intakeRows, error: intakeError } = await supabaseAdmin.rpc("claim_intake_jobs", {
        _worker: worker,
        _limit: 1,
      });
      if (intakeError) throw intakeError;
      intake = (intakeRows ?? [])[0] ?? null;
    }
    if (intake) {
      const outcome = await runWithUsageContext(
        {
          userId: intake.created_by_user_id,
          organizationId: intake.organization_id,
          feature: "case_intake_extraction",
        },
        () =>
          processIntakeDocument(supabaseAdmin, intake, {
            forceOcr: intake.extraction_mode === "force_ocr",
          }),
      );
      intakeDone++;
      if (
        outcome.status === "error" &&
        (outcome.error_code === "model_quota" || outcome.error_code === "model_unavailable")
      ) {
        halted = "ai_blocked";
      }
      continue;
    }

    // 2) Indexação completa para consulta pela IA.
    // Toda reserva passa pela função atômica do banco. Ela aplica single-flight
    // por organização, afinidade ao checkpoint e ordem das partes do PDF.
    const { data: indexRows, error: claimError } = await supabaseAdmin.rpc("claim_index_jobs", {
      _worker: worker,
      _limit: 1,
    });
    if (claimError) {
      throw claimError;
    }
    const job = (indexRows ?? [])[0];
    if (!job) break;

    console.info("[jobs] indexação reservada", {
      worker,
      job_id: job.id,
      document_id: job.document_id,
      organization_id: job.organization_id,
      continuation: Boolean(job.started_at || Object.keys(job.progress ?? {}).length > 0),
    });

    try {
      const result = await runWithUsageContext(
        {
          userId: job.requested_by_user_id,
          organizationId: job.organization_id,
          caseId: job.case_id,
          feature: "document_indexing",
        },
        () =>
          indexDocumentCore({
            supabase: supabaseAdmin,
            documentId: job.document_id,
            organizationId: job.organization_id,
            userId: job.requested_by_user_id,
            forceVision: job.force_vision,
            resumeProgress: (job.progress ?? null) as
              import("@/lib/rag/index-document.server").IndexResumeProgress | null,
            // Cada rodada deixa uma margem para persistir o checkpoint. A
            // reserva seguinte dá prioridade a este mesmo trabalho.
            deadlineAt: Math.min(deadline - 1_500, Date.now() + 40_000),
            onProgress: async (stage, detail) => {
              // Cancelamento cooperativo: o usuário pode parar a leitura de um
              // documento sem afetar os demais da fila.
              const beat = await supabaseAdmin
                .from("document_index_jobs")
                .update({ heartbeat_at: new Date().toISOString(), progress: { stage, ...(detail ?? {}) } })
                .eq("id", job.id).eq("locked_by",worker).eq("status","running")
                .select("id").maybeSingle();
              if (beat.error) throw beat.error;
              if (!beat.data) throw new Error(CANCELLED_MARKER);
            },
          }),
      );
      if (result.incomplete) {
        const ocrProgress = result.resume_progress?.phase === "ocr_processing";
        const verificationProgress = result.resume_progress?.phase === "verifying_text";
        const resumePagesDone = ocrProgress
          ? (result.resume_progress?.ocr_pages_done?.length ?? 0)
          : verificationProgress
            ? (result.resume_progress?.native_verified_pages?.length ?? 0)
            : (result.pages_done ?? null);
        const resumePagesTotal = ocrProgress
          ? (result.resume_progress?.ocr_pages_total ?? null)
          : verificationProgress
            ? (result.resume_progress?.native_candidate_pages?.length ?? null)
            : (result.pages_total ?? null);
        // Progresso real gravado: volta para a fila para continuar da próxima
        // página, sem gastar tentativas.
        await supabaseAdmin
          .from("document_index_jobs")
          .update({
            status: "queued",
            attempt_count: 0,
            progress: {
              stage: result.resume_progress?.phase ?? "extracting_text",
              ...(result.resume_progress ?? {}),
              pages_done: resumePagesDone,
              pages_total: resumePagesTotal,
              percent:
                resumePagesTotal && resumePagesDone !== null
                  ? ocrProgress
                    ? 30 + Math.round((resumePagesDone / resumePagesTotal) * 65)
                    : verificationProgress
                      ? 20 + Math.round((resumePagesDone / resumePagesTotal) * 10)
                      : 5 + Math.round((resumePagesDone / resumePagesTotal) * 15)
                  : null,
            },
            heartbeat_at: new Date().toISOString(),
            locked_by: null,
            locked_at: null,
            finished_at: null,
          })
          .eq("id", job.id)
          .eq("locked_by",worker).eq("status","running").throwOnError();
        indexDone++;
        console.info("[jobs] checkpoint salvo", {
          worker,
          job_id: job.id,
          document_id: job.document_id,
          phase: result.resume_progress?.phase ?? "extracting_text",
          pages_done: resumePagesDone,
          pages_total: resumePagesTotal,
        });
        if (Date.now() + CONTINUATION_COOLDOWN_MS < deadline) {
          await new Promise((resolve) => setTimeout(resolve, CONTINUATION_COOLDOWN_MS));
        }
        continue;
      }
      await supabaseAdmin
        .from("document_index_jobs")
        .update({
          status: "done",
          progress: {
            stage: "done",
            chunks: result.chunks,
            failed_pages: result.failed_pages,
            ocr_skipped_pages: result.ocr_skipped_pages ?? [],
            percent: 100,
          },
          finished_at: new Date().toISOString(),
          heartbeat_at: new Date().toISOString(),
          locked_by: null,
        })
        .eq("id", job.id)
        .eq("locked_by",worker).eq("status","running").throwOnError();
      indexDone++;
      console.info("[jobs] indexação concluída", {
        worker,
        job_id: job.id,
        document_id: job.document_id,
        chunks: result.chunks,
      });
    } catch (err) {
      if (err instanceof Error && err.message === CANCELLED_MARKER) {
        await supabaseAdmin
          .from("document_index_jobs")
          .update({ locked_by: null, locked_at: null, heartbeat_at: new Date().toISOString() })
          .eq("id", job.id).eq("locked_by",worker).eq("status","cancelled");
        continue;
      }
      const blocked = isAiBlocked(err);
      const raw = err instanceof Error ? err.message : String(err);
      const msg = friendlyIndexError(raw);
      const memory = /memory limit|exceeded before eof|grande demais|too large/i.test(raw);
      const exhausted = blocked || memory || job.attempt_count >= job.max_attempts;
      await supabaseAdmin
        .from("document_index_jobs")
        .update({
          status: blocked ? "paused" : exhausted ? "error" : "queued",
          last_error_code: blocked ? "ai_blocked" : memory ? "file_too_large" : "index_failed",
          last_error_message: msg.slice(0, 400),
          heartbeat_at: new Date().toISOString(),
          locked_by: null,
          finished_at: exhausted ? new Date().toISOString() : null,
        })
        .eq("id", job.id)
        .eq("locked_by",worker).eq("status","running").throwOnError();
      indexDone++;
      if (blocked) halted = "ai_blocked";
      console.error("[jobs] indexação falhou", {
        job_id: job.id,
        document_id: job.document_id,
        organization_id: job.organization_id,
        blocked,
        error_code: blocked ? "ai_blocked" : memory ? "file_too_large" : "index_failed",
        error_message: msg,
        raw_error: raw.slice(0, 1000),
        stack: err instanceof Error ? err.stack?.slice(0, 1500) : undefined,
      });

    }
  }

  const remaining = halted ? false : await hasPendingWork();

  // Retomada automática: enquanto houver trabalho e ainda houver orçamento de
  // continuações, a própria execução agenda a próxima rodada. Sem isso, o
  // documento parava depois da etapa de texto até alguém apertar "Processar
  // agora". Só encadeia quando o runtime mantém trabalho após a resposta.
  if (remaining && !halted) scheduleContinuation(opts.chainDepth ?? 0, opts.preferredDocumentId);

  return {
    processed: intakeDone + indexDone,
    intake: intakeDone,
    index: indexDone,
    remaining,
    halted,
  };
}

/** Agenda a rodada seguinte da fila sem depender de nenhuma requisição HTTP. */
function scheduleContinuation(depth: number, preferredDocumentId?: string): void {
  if (depth >= MAX_CHAIN_DEPTH) {
    console.info("[jobs] limite de continuações atingido; o cron retoma a fila", { depth });
    return;
  }
  const executionContext = getWorkerExecutionContext();
  if (!executionContext) return;

  executionContext.waitUntil(
    new Promise((resolve) => setTimeout(resolve, CHAIN_COOLDOWN_MS))
      .then(() =>
        runDocumentQueues({
          // Um trabalho por rodada: o servidor que atende o usuário não pode
          // acumular vários arquivos grandes na memória (erro 502).
          maxJobs: 1,
          timeBudgetMs: REQUEST_TIME_BUDGET_MS,
          chainDepth: depth + 1,
          preferredDocumentId,
        }),
      )
      .catch((error) => {
        console.error("[jobs] falha ao continuar a fila", { depth, error });
      }),
  );
}

/** Existe trabalho pendente em alguma das filas? */
export async function hasPendingWork(): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const staleBefore = new Date(Date.now() - STALE_RUNNING_MS).toISOString();
  const [{ count: a }, { count: b }, { count: c }] = await Promise.all([
    supabaseAdmin
      .from("case_intake_documents")
      .select("id", { count: "exact", head: true })
      .eq("status", "queued"),
    supabaseAdmin
      .from("document_index_jobs")
      .select("id", { count: "exact", head: true })
      .eq("status", "queued"),
    // Trabalho travado (bloqueio vencido) também conta como pendente: a rodada
    // seguinte o reserva de novo a partir do último ponto de retomada.
    supabaseAdmin
      .from("document_index_jobs")
      .select("id", { count: "exact", head: true })
      .eq("status", "running")
      .lt("heartbeat_at", staleBefore),
  ]);
  return (a ?? 0) > 0 || (b ?? 0) > 0 || (c ?? 0) > 0;
}


/**
 * Acorda um lote limitado no contexto da requisição. Em produção, waitUntil
 * mantém o trabalho vivo mesmo depois de a resposta chegar ao usuário.
 */
export async function kickDocumentWorker(
  opts: Pick<WorkerRunOptions, "preferredDocumentId"> = {},
): Promise<void> {
  const task = runDocumentQueues({
    // Apenas um trabalho por vez aqui: arquivos grandes consomem muita memória
    // e o servidor da requisição do usuário responderia 502.
    maxJobs: 1,
    timeBudgetMs: REQUEST_TIME_BUDGET_MS,
    preferredDocumentId: opts.preferredDocumentId,
  });
  const executionContext = getWorkerExecutionContext();
  if (executionContext) {
    executionContext.waitUntil(
      task.catch((error) => {
        console.error("[jobs] falha ao acordar processador", error);
        throw error;
      }),
    );
    return;
  }

  // Desenvolvimento e runtimes sem waitUntil mantêm a requisição viva até o
  // lote limitado terminar. Assim o trabalho nunca depende de um fetch solto.
  await task;
}
