import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteDocument,
  getDocumentUrl,
  listDocumentImagePages,
} from "@/lib/documents.functions";
import {
  cancelIndexJob,
  forceIndexNow,
  listIndexJobs,
  resumeStalledCaseJobs,
  type IndexJobView,
} from "@/lib/index-jobs.functions";
import { indexDocument } from "@/lib/rag.functions";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  describeReadingStage,
  isResuming,
  readingProgressPercent,
} from "@/lib/documents/reading-eta";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  BrainCircuit,
  CheckCircle,
  Clock,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  ScanText,
  XCircle,
  Trash2,
} from "lucide-react";
import { activityTitle, pendingImages, readingSummary } from "@/lib/documents/reading-status";
import { isDocUsable, isReading } from "@/lib/documents/usable";
import { baseDocumentName } from "@/lib/documents/naming";
import { ConfirmActionButton } from "./confirm-action-button";
import { UploadDialog } from "./upload-dialog";
import { DocumentAuditDialog } from "./document-audit-dialog";
import { DocumentFolderTree, DocumentMoveButton } from "./document-folder-tree";

export interface DocItem {
  id: string;
  filename: string;
  file_type: string;
  file_size: number | null;
  processing_status: string;
  created_at: string | null;
  split_group_id?: string | null;
  part_index?: number | null;
  part_count?: number | null;
  page_offset?: number | null;
  page_count?: number | null;
  folder_id?: string | null;
  relative_path?: string | null;
}

function formatBytes(b: number | null) {
  if (!b) return "—";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return `${(b / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

const STAGE_LABEL: Record<string, string> = {
  download: "baixando o arquivo",
  parse: "abrindo o arquivo",
  extracting_text: "lendo o texto",
  text_extraction: "lendo o texto",
  verifying_text: "confirmando a camada textual",
  ocr_processing: "lendo imagens (OCR)",
  ocr: "lendo imagens (OCR)",
  chunking: "dividindo em trechos",
  embedding: "preparando para busca",
  analyzing: "analisando",
  finalizing: "confirmando o índice de busca",
  done: "concluído",
};

/** Explica em português o que está de fato acontecendo com o documento. */
function jobDetail(job: IndexJobView | undefined): string | null {
  if (!job) return null;
  if (job.status === "running") {
    const stage = job.stage ? (STAGE_LABEL[job.stage] ?? job.stage) : "processando";
    const pages = job.pages_total && job.pages_done != null
      ? ` · ${job.pages_done} de ${job.pages_total} páginas nesta etapa`
      : job.pages ? ` · ${job.pages} páginas` : "";
    if (job.stalled)
      return `A leitura começou (${stage}) mas parou de responder. Use "Processar agora".`;
    const warning = job.step_warning ? ` ${job.step_warning}` : "";
    return `${stage.charAt(0).toUpperCase() + stage.slice(1)}${pages}.${warning}`;
  }
  if (job.status === "queued") {
    const warning = job.step_warning ? ` ${job.step_warning}` : "";
    if (job.stalled) {
      const saved = job.pages_done ? ` Progresso salvo em ${job.pages_done} de ${job.pages_total ?? "?"} páginas.` : "";
      return `Fila sem atividade há mais de cinco minutos.${saved} Use “Processar agora” para solicitar a retomada.`;
    }
    if (isResuming(job)) {
      const action =
        job.stage === "verifying_text"
          ? "páginas verificadas na segunda leitura do texto"
          : "páginas concluídas nesta etapa";
      return `Progresso salvo: ${job.pages_done} de ${job.pages_total ?? "?"} ${action}. Aguardando a próxima execução.${warning}`;
    }
    if (job.queue_position === 1)
      return `Primeiro na fila. Aguardando o início da leitura.${warning}`;
    if (job.queue_position && job.queue_position > 1)
      return `Posição na fila · ${job.queue_position}.${warning}`;
    return `Na fila do servidor.${warning}`;
  }
  if (job.status === "paused")
    return "Leitura pausada por limite da IA. Verifique os créditos e tente de novo.";
  if (job.status === "error")
    return `Falhou após ${job.attempt_count} tentativa(s): ${
      job.last_error_message ?? job.step_warning ?? "erro no processamento"
    }`;
  return null;
}

/**
 * Catálogo das páginas em imagem: o que cada página é, sem transcrição.
 * Carregado somente quando o usuário abre a lista — não pesa na tela.
 */
function ImagePageCatalog({
  documentId,
  count,
  onOpenPage,
}: {
  documentId: string;
  count: number;
  onOpenPage: (page: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const listFn = useServerFn(listDocumentImagePages);
  const query = useQuery({
    queryKey: ["document-image-pages", documentId],
    queryFn: () => listFn({ data: { document_id: documentId } }),
    enabled: open,
  });
  const pages = query.data ?? [];

  return (
    <div className="w-full">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-1 text-xs"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown className="mr-1 h-3 w-3" />
        ) : (
          <ChevronRight className="mr-1 h-3 w-3" />
        )}
        {open ? "Fechar lista de páginas" : `Ver páginas pendentes (${count})`}
      </Button>
      {open && (
        <div className="mt-1 space-y-1 rounded-md border border-border/60 p-2">
          {query.isPending && (
            <p className="text-xs text-muted-foreground">Carregando o catálogo…</p>
          )}
          {!query.isPending && pages.length === 0 && (
            <p className="text-xs text-muted-foreground">
              O catálogo dessas páginas ainda não foi gerado. Ele aparece assim que a leitura do
              documento termina.
            </p>
          )}
          {pages.map((page) => (
            <div
              key={page.id}
              className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/40 pb-1 last:border-0 last:pb-0"
            >
              <div className="min-w-0">
                <span className="text-xs font-medium text-foreground">
                  Página {page.page_number} · {page.label}
                </span>
                {page.description && (
                  <p className="text-xs leading-snug text-muted-foreground">{page.description}</p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 text-xs"
                onClick={() => onOpenPage(page.page_local ?? page.page_number)}
              >
                Abrir página
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusCell({
  status,
  job,
  documentId,
  onOpenImagePage,
  onRetry,
  retrying,
  onForce,
  forcing,
  onCancel,
  cancelling,
  onReadImages,
  readingImages,
  compact,
}: {
  compact?: boolean;
  status: string;
  job?: IndexJobView;
  documentId: string;
  onOpenImagePage: (page: number) => void;
  onRetry: () => void;
  retrying: boolean;
  onForce: () => void;
  forcing: boolean;
  onCancel: () => void;
  cancelling: boolean;
  onReadImages: () => void;
  readingImages: boolean;
}) {
  const isError = status.startsWith("error") || job?.status === "error" || job?.status === "paused";
  const isEmpty = status === "empty";
  const isPartial = status.startsWith("partial");
  const canRetry = isError || isEmpty;
  const detail = jobDetail(job);
  const canForce = status !== "ready" && !isPartial && !isEmpty && status !== "cancelled";
  const imagePages = pendingImages(status);

  const inProgress =
    status !== "ready" &&
    status !== "cancelled" &&
    !isPartial &&
    !isEmpty &&
    !status.startsWith("error") &&
    job?.status !== "error";
  const isQueuedOnly =
    status === "queued" || status === "pending" || (!!job && job.status === "queued");
  // Um job sem heartbeat recente não está mais executando: precisa permitir retomada.
  const isRunningNow = inProgress && !isQueuedOnly && !job?.stalled;
  const pct = readingProgressPercent(job, status);
  const stageInfo = describeReadingStage(job, status);

  const map: Record<string, { icon: typeof Clock; color: string; label: string; hint: string }> = {
    queued: {
      icon: Clock,
      color: "text-muted-foreground",
      label: "Na fila",
      hint: "O documento foi recebido e está aguardando a vez de ser lido. A leitura ainda não começou.",
    },
    pending: {
      icon: Clock,
      color: "text-muted-foreground",
      label: "Na fila",
      hint: "O documento foi recebido e está aguardando a vez de ser lido.",
    },
    extracting_text: {
      icon: BrainCircuit,
      color: "text-primary animate-pulse",
      label: "Lendo o texto",
      hint: "Estamos extraindo o texto das páginas do arquivo.",
    },
    ocr_processing: {
      icon: BrainCircuit,
      color: "text-primary animate-pulse",
      label: "Lendo imagens (OCR)",
      hint: "O arquivo é digitalizado; estamos reconhecendo o texto das imagens.",
    },
    analyzing: {
      icon: BrainCircuit,
      color: "text-primary animate-pulse",
      label: "Analisando",
      hint: "Organizando o conteúdo para consulta.",
    },
    processing: {
      icon: BrainCircuit,
      color: "text-primary animate-pulse",
      label: "Processando",
      hint: "O documento está sendo preparado para consulta.",
    },
    cancelled: {
      icon: XCircle,
      color: "text-muted-foreground",
      label: "Cancelado",
      hint: 'A leitura deste documento foi cancelada. Use "Processar agora" para retomar quando quiser.',
    },
    ready: {
      icon: CheckCircle,
      color: "text-emerald-500",
      label: "Pronto",
      hint: "Documento pronto para ser consultado pelo JurisMind.",
    },
    empty: {
      icon: AlertTriangle,
      color: "text-amber-500",
      label: "Sem texto",
      hint: 'Sem trechos para consulta. Tente novamente para verificar a camada de texto antes de usar OCR.',
    },
  };
  const info = job?.stalled
    ? {
        icon: AlertTriangle,
        color: "text-amber-500",
        label: job.status === "queued" ? "Fila sem atividade" : "Processamento interrompido",
        hint: 'O servidor deixou de atualizar este documento. Use "Processar agora" para retomar do último ponto salvo.',
      }
    : isError
      ? {
          icon: AlertCircle,
          color: "text-destructive",
          label: "Erro",
          hint:
            job?.last_error_message ||
            status.replace(/^error:\s*/, "") ||
            "Falha ao processar o documento.",
        }
      : isPartial
        ? {
            icon: AlertTriangle,
            color: "text-amber-500",
            label: "Leitura parcial",
            hint: imagePages > 0
              ? (imagePages === 1 ? "1 página aguarda" : imagePages + " páginas aguardam") +
                " leitura por imagem. O chat só consulta o conteúdo já extraído."
              : status.replace(/^partial:\s*/, ""),
          }
        : isResuming(job)
          ? {
              icon: Clock,
              color: "text-muted-foreground",
              label: "Continuação na fila",
              hint: "O progresso já realizado foi salvo e a próxima execução continuará do mesmo ponto.",
            }
          : (map[status] ?? {
              icon: Clock,
              color: "text-muted-foreground",
              label: "Processando",
              hint: "O documento está sendo preparado para consulta.",
            });
  const Icon = info.icon;
  // Fora do documento em leitura, mostramos apenas o estado — sem detalhes nem barras.
  const brief = compact && !isEmpty && !isError && !isPartial && imagePages === 0;
  const badge = (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-2">
            <Icon className={`h-4 w-4 ${info.color}`} />
            <span className="text-xs">{info.label}</span>
          </div>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">{info.hint}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
  if (brief) return badge;
  return (
    <div className="flex w-full flex-col items-start gap-1.5">
      {badge}
      {status !== "ready" && status !== "cancelled" && !isPartial && pct !== null && (
        <div className="w-full">
          <Progress value={pct} className="h-1.5" aria-label={`Progresso da leitura: ${pct}%`} />
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-foreground">
              {stageInfo?.title ?? "Processando"}
            </span>
            <span className="text-xs text-muted-foreground">{pct}%</span>
          </div>
          {stageInfo && (
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
              {stageInfo.description}
            </p>
          )}
          <p className="mt-0.5 text-xs text-muted-foreground" aria-live="polite">
            {stageInfo?.eta ?? "Tempo restante ainda sendo calculado"}
          </p>
        </div>
      )}
      {status !== "ready" && (
        <span className="text-xs leading-snug text-muted-foreground">
          {detail ?? info.hint}
        </span>
      )}

      {isPartial && imagePages > 0 && (
        <ImagePageCatalog
          documentId={documentId}
          count={imagePages}
          onOpenPage={onOpenImagePage}
        />
      )}

      {isPartial && imagePages > 0 && (
        <ConfirmActionButton
          variant="outline"
          className="h-7 text-xs"
          icon={<ScanText className="mr-1 h-3 w-3" />}
          label={`Ler ${imagePages} ${imagePages === 1 ? "página" : "páginas"} por imagem`}
          ariaLabel={`Ler as ${imagePages} páginas em imagem deste documento`}
          loading={readingImages}
          onConfirm={onReadImages}
          title="Ler as páginas em imagem deste documento?"
          description="A extração de texto foi insuficiente nessas páginas. A leitura por imagem pode consumir créditos de IA."
          confirmLabel="Ler as páginas em imagem"
        />
      )}

      {(inProgress || canForce || status === "cancelled") && (
        <div className="flex flex-wrap items-center gap-2">
          {(canForce || status === "cancelled") && (
            <ConfirmActionButton
              variant="outline"
              className="h-7 text-xs"
              icon={<Play className="mr-1 h-3 w-3" />}
              label={status === "cancelled" ? "Retomar leitura" : "Processar agora"}
              ariaLabel={
                status === "cancelled"
                  ? "Retomar a leitura deste documento"
                  : "Processar este documento agora"
              }
              loading={forcing}
              disabled={isRunningNow}
              disabledHint="Este documento já está sendo lido agora."
              onConfirm={onForce}
              title={
                status === "cancelled"
                  ? "Retomar a leitura deste documento?"
                  : "Processar este documento agora?"
              }
              description="A solicitação pode retomar outros documentos da fila e consumir créditos de IA. O progresso já salvo será preservado."
              confirmLabel={status === "cancelled" ? "Retomar leitura" : "Processar agora"}
            />
          )}

          {inProgress && (
            <ConfirmActionButton
              variant="ghost"
              className="h-7 text-xs text-muted-foreground hover:text-destructive"
              icon={<XCircle className="mr-1 h-3 w-3" />}
              label="Cancelar leitura"
              ariaLabel="Cancelar a leitura deste documento"
              loading={cancelling}
              onConfirm={onCancel}
              title="Cancelar a leitura deste documento?"
              description="A leitura em andamento será interrompida. Os outros documentos continuam sendo lidos normalmente e você pode retomar este depois."
              confirmLabel="Cancelar leitura"
            />
          )}
        </div>
      )}

      {canRetry && (
        <Button
          variant="outline"
          size="sm"
          className="h-6 text-xs"
          onClick={onRetry}
          disabled={retrying}
          aria-label={isError ? "Reindexar documento" : "Tentar extrair novamente"}
        >
          {retrying ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="mr-1 h-3 w-3" />
          )}
          {isError ? "Reindexar" : "Tentar novamente"}
        </Button>
      )}
    </div>
  );
}

export function DocumentList({
  caseId,
  documents,
  selectedDocIds,
  onToggleSelect,
  onSelectAll,
  onDeselectAll,
}: {
  caseId: string;
  documents: DocItem[];
  selectedDocIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}) {
  const queryClient = useQueryClient();
  const deleteFn = useServerFn(deleteDocument);
  const indexFn = useServerFn(indexDocument);
  const jobsFn = useServerFn(listIndexJobs);
  const forceFn = useServerFn(forceIndexNow);
  const cancelFn = useServerFn(cancelIndexJob);
  const resumeStalledFn = useServerFn(resumeStalledCaseJobs);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [visionId, setVisionId] = useState<string | null>(null);
  const [forcingId, setForcingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [resumingStalled, setResumingStalled] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [previewDoc, setPreviewDoc] = useState<DocItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const docUrlFn = useServerFn(getDocumentUrl);

  const pending = documents.some(
    (d) => isReading(d.processing_status),
  );
  const jobsQuery = useQuery({
    queryKey: ["index-jobs", caseId],
    queryFn: () => jobsFn({ data: { case_id: caseId } }),
    enabled: documents.length > 0,
    refetchInterval: pending ? 6_000 : false,
  });
  const jobs = new Map((jobsQuery.data?.jobs ?? []).map((j) => [j.document_id, j] as const));
  const stalledCount = (jobsQuery.data?.jobs ?? []).filter((job) => job.status === "running" && job.stalled).length;

  // Cada leitura do andamento também atualiza a lista de documentos.
  const jobsSignature = (jobsQuery.data?.jobs ?? [])
    .map((j) => `${j.document_id}:${j.status}:${j.stage ?? ""}`)
    .join("|");
  useEffect(() => {
    if (!jobsSignature) return;
    void queryClient.invalidateQueries({ queryKey: ["documents", caseId] });
  }, [jobsSignature, caseId, queryClient]);

  const onForce = async (id: string) => {
    setForcingId(id);
    try {
      await forceFn({ data: { document_id: id } });
      toast.success("Leitura reiniciada agora — o andamento aparece aqui.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setForcingId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["documents", caseId] }),
        queryClient.invalidateQueries({ queryKey: ["index-jobs", caseId] }),
      ]);
    }
  };

  /** Leitura por imagem sob pedido: só as páginas sem texto próprio. */
  const onReadImages = async (id: string) => {
    setVisionId(id);
    try {
      await forceFn({ data: { document_id: id, force_vision: true } });
      toast.success("Leitura por imagem solicitada. Acompanhe a fila aqui.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setVisionId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["documents", caseId] }),
        queryClient.invalidateQueries({ queryKey: ["index-jobs", caseId] }),
      ]);
    }
  };


  const onCancel = async (id: string) => {
    setCancellingId(id);
    try {
      await cancelFn({ data: { document_id: id } });
      toast.success("Leitura cancelada. Os outros documentos seguem normalmente.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCancellingId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["documents", caseId] }),
        queryClient.invalidateQueries({ queryKey: ["index-jobs", caseId] }),
      ]);
    }
  };

  const onResumeStalled = async () => {
    setResumingStalled(true);
    try {
      const result = await resumeStalledFn({ data: { case_id: caseId } });
      toast.success(
        result.resumed > 0
          ? `${result.resumed} leitura(s) retomada(s) do último ponto salvo.`
          : "Nenhuma leitura interrompida foi encontrada.",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setResumingStalled(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["documents", caseId] }),
        queryClient.invalidateQueries({ queryKey: ["index-jobs", caseId] }),
      ]);
    }
  };

  const onRetry = async (id: string) => {
    setRetryingId(id);
    try {
      const res = await indexFn({ data: { document_id: id } });
      toast.success(
        res.queued
          ? "Documento grande: a leitura continua no servidor e o status é atualizado aqui."
          : `Reprocessado: ${res.chunks} trechos`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRetryingId(null);
      await queryClient.invalidateQueries({ queryKey: ["documents", caseId] });
    }
  };

  const onVision = async (id: string, name: string) => {
    if (
      !confirm(
        `Revisar "${name}" e ler as páginas sem texto por OCR?\n\nEm PDFs, o OCR é reservado às páginas de imagem sem texto suficiente. A leitura pode consumir créditos de IA.`,
      )
    )
      return;
    setVisionId(id);
    try {
      const res = await indexFn({ data: { document_id: id, force_vision: true } });
      toast.success(
        res.queued
          ? "Documento grande: a leitura por imagem continua no servidor."
          : `Leitura por imagem concluída: ${res.chunks} trechos (${res.vision_chunks} de imagem)`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setVisionId(null);
      await queryClient.invalidateQueries({ queryKey: ["documents", caseId] });
    }
  };

  const onDelete = async (id: string, name: string) => {
    if (!confirm(`Excluir "${name}"? Esta ação é permanente.`)) return;
    try {
      await deleteFn({ data: { id } });
      toast.success("Documento excluído");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["documents", caseId] });
    }
  };

  const { complete, partial } = readingSummary(documents);

  /** Documento em leitura agora (ou o próximo da fila) fica destacado no topo. */
  const activeDoc =
    documents.find((d) => jobs.get(d.id)?.status === "running" && !jobs.get(d.id)?.stalled) ??
    documents.find((d) => jobs.get(d.id)?.stalled) ??
    documents.find((d) => jobs.get(d.id)?.status === "queued") ??
    null;

  const groups = buildDocumentGroups(documents);

  const openPreview = async (d: DocItem) => {
    setPreviewDoc(d);
    setPreviewUrl(null);
    try {
      const res = await docUrlFn({ data: { id: d.id } });
      setPreviewUrl(res.url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setPreviewDoc(null);
    }
  };

  /** Abre a visualização do documento já na página em imagem escolhida. */
  const onOpenImagePage = async (d: DocItem, page: number) => {
    setPreviewDoc(d);
    setPreviewUrl(null);
    try {
      const res = await docUrlFn({ data: { id: d.id } });
      setPreviewUrl(`${res.url}#page=${page}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setPreviewDoc(null);
    }
  };

  const renderRow = (d: DocItem, opts?: { part?: boolean }) => {
    const ready = isDocUsable(d.processing_status);
    const isActive = activeDoc?.id === d.id;
    const label =
      opts?.part && d.part_index
        ? `Parte ${d.part_index}${d.part_count ? ` de ${d.part_count}` : ""}`
        : d.filename;
    return (
      <div
        key={d.id}
        className={`flex flex-col gap-2 px-3 py-3 sm:px-4 ${opts?.part ? "pl-8 sm:pl-12" : ""}`}
      >
        <div className="flex items-start gap-3">
          <Checkbox
            className="mt-0.5 shrink-0"
            checked={selectedDocIds.has(d.id)}
            disabled={!ready && !selectedDocIds.has(d.id)}
            onCheckedChange={() => onToggleSelect(d.id)}
            aria-label={`Usar ${label} nas perguntas`}
          />
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => void openPreview(d)}
              className="block max-w-full truncate text-left text-sm font-medium hover:underline"
              title={d.filename}
            >
              {label}
            </button>
            <p className="truncate text-xs text-muted-foreground">
              {formatBytes(d.file_size)}
              {d.page_count
                ? ` · páginas ${(d.page_offset ?? 0) + 1}–${(d.page_offset ?? 0) + d.page_count}`
                : ""}
              {d.created_at ? ` · ${new Date(d.created_at).toLocaleDateString("pt-BR")}` : ""}
            </p>
          </div>
          {!isActive && (
            <div className="hidden max-w-[45%] shrink-0 sm:block"><StatusCell
              status={d.processing_status}
              job={jobs.get(d.id)}
              documentId={d.id}
              onOpenImagePage={(page) => void onOpenImagePage(d, page)}
              compact={!isActive}
              onRetry={() => onRetry(d.id)}
              retrying={retryingId === d.id}
              onForce={() => onForce(d.id)}
              forcing={forcingId === d.id}
              onCancel={() => onCancel(d.id)}
              cancelling={cancellingId === d.id}
              onReadImages={() => onReadImages(d.id)}
              readingImages={visionId === d.id}
            /></div>
          )}
          <div className="flex shrink-0 items-center gap-1">
            <DocumentMoveButton documentId={d.id} caseId={caseId} />
            {(d.processing_status.startsWith("error") || d.processing_status === "empty") && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-primary"
                disabled={retryingId === d.id}
                onClick={() => onRetry(d.id)}
                aria-label={`Reindexar ${d.filename}`}
              >
                {retryingId === d.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-primary"
              disabled={visionId === d.id}
              onClick={() => onVision(d.id, d.filename)}
              aria-label={`Usar OCR no documento ${d.filename}`}
            >
              {visionId === d.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ScanText className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
              onClick={() => onDelete(d.id, d.filename)}
              aria-label={`Excluir documento ${d.filename}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className={isActive ? "pl-10" : "pl-10 sm:hidden"}><StatusCell
              status={d.processing_status}
              job={jobs.get(d.id)}
              documentId={d.id}
              onOpenImagePage={(page) => void onOpenImagePage(d, page)}
              compact={!isActive}
              onRetry={() => onRetry(d.id)}
              retrying={retryingId === d.id}
              onForce={() => onForce(d.id)}
              forcing={forcingId === d.id}
              onCancel={() => onCancel(d.id)}
              cancelling={cancellingId === d.id}
              onReadImages={() => onReadImages(d.id)}
              readingImages={visionId === d.id}
            /></div>
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardTitle className="text-lg flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> Documentos do Caso
          </CardTitle>
          <CardDescription>
            Total {documents.length} · Leitura completa {complete} · Leitura parcial {partial}
            {partial > 0 && <span className="mt-1 block">Em arquivos parciais, o chat só consulta o conteúdo já extraído.</span>}
          </CardDescription>
          {complete + partial > 0 && (
            <div className="mt-2 flex gap-2 text-xs">
              <Button variant="link" size="sm" className="h-auto p-0" onClick={onSelectAll}>
                Marcar todos
              </Button>
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-muted-foreground"
                onClick={onDeselectAll}
              >
                Desmarcar todos
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stalledCount > 0 && (
            <ConfirmActionButton
              variant="outline"
              icon={<RefreshCw className="mr-1 h-4 w-4" />}
              label={`Retomar ${stalledCount} interrompido${stalledCount === 1 ? "" : "s"}`}
              ariaLabel="Retomar leituras interrompidas"
              loading={resumingStalled}
              onConfirm={onResumeStalled}
              title="Retomar as leituras interrompidas?"
              description="O progresso já salvo será preservado. Os documentos voltarão à fila e a leitura continuará do último ponto concluído."
              confirmLabel="Retomar leituras"
            />
          )}
          <DocumentAuditDialog caseId={caseId} />
          <UploadDialog
            caseId={caseId}
            existingDocuments={documents.map((d) => ({ id: d.id, filename: d.filename }))}
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {documents.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum documento ainda. Clique em "Carregar" para começar.
          </p>
        ) : (
          <>
            {activeDoc && (
              <div className="rounded-lg border border-primary/40 bg-primary/5">
                <p className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-primary sm:px-4">
                  {activityTitle(jobs.get(activeDoc.id))}
                </p>
                {renderRow(activeDoc)}
              </div>
            )}
            <DocumentFolderTree
              caseId={caseId}
              documents={groups.map((group) => ({ ...group, id: group.parts[0]?.id ?? group.key, folder_id: group.parts[0]?.folder_id ?? null }))}
              renderDocument={(g) =>
                g.parts.length > 1 ? (
                  <div key={g.key}>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => {
                          const next = new Set(prev);
                          if (next.has(g.key)) next.delete(g.key);
                          else next.add(g.key);
                          return next;
                        })
                      }
                      className="flex w-full items-center gap-2 px-3 py-3 text-left hover:bg-muted/50 sm:px-4"
                      aria-expanded={expandedGroups.has(g.key)}
                    >
                      {expandedGroups.has(g.key) ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{g.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {readingSummary(g.parts).complete}/{g.parts.length} completas · {readingSummary(g.parts).partial} parciais
                      </span>
                    </button>
                    {expandedGroups.has(g.key) && (
                      <div className="divide-y border-t bg-muted/20">
                        {g.parts.map((p) => renderRow(p, { part: true }))}
                      </div>
                    )}
                  </div>
                ) : (
                  renderRow(g.parts[0]!)
                )
              }
            />
          </>
        )}
      </CardContent>

      <Dialog
        open={!!previewDoc}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewDoc(null);
            setPreviewUrl(null);
          }
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">{previewDoc?.filename}</DialogTitle>
          </DialogHeader>
          {previewUrl ? (
            <>
              <iframe
                src={previewUrl}
                title={previewDoc?.filename ?? "Documento"}
                className="h-[70vh] w-full rounded-md border"
              />
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-primary hover:underline"
              >
                Abrir em nova aba
              </a>
            </>
          ) : (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

interface DocGroup {
  key: string;
  id?: string;
  folder_id?: string | null;
  name: string;
  parts: DocItem[];
}

/** Agrupa as partes de um mesmo documento dividido sob um cabeçalho expansível. */
export function buildDocumentGroups(documents: DocItem[]): DocGroup[] {
  const groups: DocGroup[] = [];
  const byKey = new Map<string, DocGroup>();
  for (const d of documents) {
    const key = d.split_group_id ?? d.id;
    let g = byKey.get(key);
    if (!g) {
      g = { key, name: baseDocumentName(d.filename), parts: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    g.parts.push(d);
  }
  for (const g of groups) {
    g.parts.sort((a, b) => (a.part_index ?? 0) - (b.part_index ?? 0));
  }
  return groups;
}
