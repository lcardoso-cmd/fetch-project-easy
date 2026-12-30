import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  BrainCircuit,
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  ArrowUpRight,
  ListFilter,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FolderKanban,
  Loader2,
  Plus,
  RotateCcw,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { getCases } from "@/lib/cases.functions";
import { createTask, toggleTask } from "@/lib/tasks.functions";
import { listOrgMembers } from "@/lib/organization.functions";
import { forceIndexNow } from "@/lib/index-jobs.functions";
import { getCockpit, type CockpitData } from "@/lib/cockpit.functions";
import { normalizeTitle, type PriorityItem } from "@/lib/cockpit/cockpit-core";
import { AddTaskDialog } from "@/components/tasks/add-task-dialog";
import { AddEventDialog } from "@/components/work/add-event-dialog";
import { useAccess } from "@/hooks/use-access";
import { routeRuleFor } from "@/lib/route-permissions";
import { cn } from "@/lib/utils";

const RETURN_STORAGE_KEY = "jm.accessReturn";

export const Route = createFileRoute("/_authenticated/painel")({
  validateSearch: (s) =>
    z
      .object({
        next: z.string().optional(),
        escopo: z.enum(["meu", "escritorio"]).optional(),
        foco: z
          .enum(["tudo", "prazos", "tarefas", "documentos", "hoje", "atrasadas", "falhas"])
          .optional(),
      })
      .parse(s),
  component: HomePage,
});

function dateLabel(iso: string | null, withTime = true) {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const tomorrow = new Date(today.getTime() + 86400000);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();
  const time = withTime
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : "";
  if (sameDay) return time ? `Hoje, ${time}` : "Hoje";
  if (isTomorrow) return time ? `Amanhã, ${time}` : "Amanhã";
  const date = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return time ? `${date}, ${time}` : date;
}

const KIND_LABEL: Record<PriorityItem["kind"], string> = {
  task: "Tarefa",
  event: "Prazo",
  document: "Documento",
};

const KIND_ICON = {
  task: ClipboardList,
  event: CalendarClock,
  document: FileText,
} as const;

function HomePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [create, setCreate] = useState<"document" | "task" | "event" | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { next, escopo, foco } = Route.useSearch();
  const { hasOrgPermission, hasPlatformRole, isLoading: accessLoading } = useAccess();

  const pendingReturn =
    next ??
    (typeof window !== "undefined"
      ? (sessionStorage.getItem(RETURN_STORAGE_KEY) ?? undefined)
      : undefined);
  const pendingRule = pendingReturn ? routeRuleFor(pendingReturn) : null;
  const allowsPending = pendingRule
    ? "permission" in pendingRule
      ? hasOrgPermission(pendingRule.permission)
      : hasPlatformRole(pendingRule.platformRole)
    : true;
  const canReturn = !!pendingReturn && (!pendingRule || (!accessLoading && allowsPending));

  useEffect(() => {
    if (!pendingReturn || accessLoading) return;
    if (pendingRule && !allowsPending) return;
    try {
      sessionStorage.removeItem(RETURN_STORAGE_KEY);
    } catch {
      /* noop */
    }
    navigate({ to: pendingReturn, replace: true });
  }, [pendingReturn, pendingRule, allowsPending, accessLoading, navigate]);

  const scope = escopo === "escritorio" ? "org" : "mine";
  const filter = foco ?? "tudo";
  const labels = {
    tudo: "Todas",
    prazos: "Prazos",
    tarefas: "Tarefas",
    documentos: "Documentos",
    hoje: "Hoje",
    atrasadas: "Atrasadas",
    falhas: "Falhas",
  };
  useEffect(() => setExpanded(false), [filter, scope]);

  const cockpitFn = useServerFn(getCockpit);
  const getCasesFn = useServerFn(getCases);
  const teamFn = useServerFn(listOrgMembers);
  const toggleTaskFn = useServerFn(toggleTask);
  const createTaskFn = useServerFn(createTask);
  const reprocessFn = useServerFn(forceIndexNow);

  const cockpitQuery = useQuery<CockpitData>({
    queryKey: ["cockpit", scope],
    queryFn: () => cockpitFn({ data: { scope } }),
    refetchInterval: 30_000,
  });
  const data = cockpitQuery.data;

  const { data: cases = [] } = useQuery({ queryKey: ["cases"], queryFn: () => getCasesFn() });
  const { data: team = [] } = useQuery({ queryKey: ["org-members"], queryFn: () => teamFn() });

  const assignees = useMemo(() => team.map((m) => ({ id: m.id, name: m.name })), [team]);
  const caseOptions = useMemo(() => cases.map((c) => ({ id: c.id, title: c.title })), [cases]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["cockpit"] });
    void qc.invalidateQueries({ queryKey: ["tasks"] });
  };

  const setScope = (value: "mine" | "org") =>
    navigate({
      to: "/painel",
      search: (prev) => ({ ...prev, escopo: value === "org" ? "escritorio" : "meu" }),
      replace: true,
    });

  const setFilter = (value: keyof typeof labels) =>
    navigate({ to: "/painel", search: (prev) => ({ ...prev, foco: value }), replace: true });

  // Visão do escritório só existe quando o servidor confirma a permissão.
  const canViewOrg = data?.canViewOrganization ?? false;
  useEffect(() => {
    if (data && escopo === "escritorio" && !data.canViewOrganization) {
      navigate({ to: "/painel", search: (prev) => ({ ...prev, escopo: "meu" }), replace: true });
    }
  }, [data, escopo, navigate]);

  const priorities = (data?.priorities ?? []).filter((p) => {
    if (filter === "hoje") return p.state === "today";
    if (filter === "atrasadas") return p.kind === "task" && p.state === "overdue";
    if (filter === "falhas") return p.kind === "document" && p.state === "failed";
    if (filter === "tudo") return true;
    if (filter === "prazos")
      return p.kind === "event" || (p.kind === "task" && p.state === "today");
    if (filter === "tarefas") return p.kind === "task";
    return p.kind === "document";
  });

  const completeTask = async (item: PriorityItem) => {
    const id = item.id.replace(/^task-/, "");
    try {
      await toggleTaskFn({ data: { id, done: true } });
      refresh();
      toast.success("Tarefa concluída");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível concluir");
    }
  };

  const reprocess = async (documentId: string) => {
    try {
      await reprocessFn({ data: { document_id: documentId } });
      toast.success("Documento recolocado na fila de leitura");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível reprocessar");
    }
  };

  return (
    <div className="jm-day mx-auto w-full max-w-[1350px] space-y-5 sm:space-y-7">
      {pendingReturn && !canReturn ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <div>
            <p className="font-medium">Aguardando liberação de acesso</p>
            <p className="text-muted-foreground">
              Assim que o administrador liberar, retornaremos para{" "}
              <code className="rounded bg-muted px-1 py-0.5">{pendingReturn}</code>.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => navigate({ to: pendingReturn })}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-page-title">
            {canViewOrg ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 font-semibold tracking-tight"
                    aria-label="Alternar visão do painel"
                  >
                    {scope === "org" ? "Escritório" : "Meu dia"}
                    <ChevronDown className="size-4 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  <DropdownMenuRadioGroup
                    value={scope}
                    onValueChange={(v) => setScope(v === "org" ? "org" : "mine")}
                  >
                    <DropdownMenuRadioItem className="min-h-11" value="mine">
                      Meu dia
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem className="min-h-11" value="org">
                      Escritório
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              "Meu dia"
            )}
          </h1>
          <p className="text-[13px] text-muted-foreground first-letter:uppercase sm:text-sm">
            {new Date().toLocaleDateString("pt-BR", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "America/Sao_Paulo",
            })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {hasOrgPermission("ai.use") && (
            <Button asChild variant="ghost" className="hidden lg:inline-flex">
              <Link to="/assistente">
                <BrainCircuit /> Consultar IA
              </Link>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-11 gap-2 px-4">
                <Plus strokeWidth={2.2} /> Novo
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="w-56 rounded-md p-1.5 shadow-sm [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:gap-3 [&_[role=menuitem]]:rounded-lg"
            >
              {hasOrgPermission("cases.create") && (
                <DropdownMenuItem asChild>
                  <Link to="/assistencias/nova">
                    <FolderKanban /> Novo caso
                  </Link>
                </DropdownMenuItem>
              )}
              {hasOrgPermission("documents.upload") && (
                <DropdownMenuItem onSelect={() => setCreate("document")}>
                  <Upload /> Enviar documentos
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setCreate("task")}>
                <ClipboardCheck /> Criar tarefa
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setCreate("event")}>
                <CalendarPlus /> Criar evento
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {hasOrgPermission("documents.upload") && (
        <UploadCasePicker
          cases={caseOptions}
          open={create === "document"}
          setOpen={(v) => setCreate(v ? "document" : null)}
          canCreate={hasOrgPermission("cases.create")}
        />
      )}
      <AddTaskDialog
        open={create === "task"}
        onOpenChange={(v) => setCreate(v ? "task" : null)}
        assignees={assignees}
        cases={caseOptions}
        onCreate={async (p) => {
          try {
            await createTaskFn({
              data: {
                title: p.title,
                status: p.status,
                due_date: p.due_date,
                assigned_to_user_id: p.assigned_to_user_id,
                case_id: p.case_id ?? null,
                priority: "medium",
              },
            });
            refresh();
            toast.success("Tarefa criada");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Erro ao criar tarefa");
          }
        }}
      />
      <AddEventDialog
        open={create === "event"}
        onOpenChange={(v) => setCreate(v ? "event" : null)}
        cases={caseOptions}
      />

      {cockpitQuery.isError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium">Não foi possível carregar o painel.</p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => cockpitQuery.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}

      {/* Indicadores */}
      {cockpitQuery.isError ? null : cockpitQuery.isLoading || !data ? (
        <div className="jm-stats">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[76px] w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="jm-stats">
          <Indicator
            label="Prazos de hoje"
            short="Hoje"
            value={data.indicators.deadlinesToday}
            icon={CalendarClock}
            tone={data.indicators.deadlinesToday > 0 ? "attention" : "neutral"}
            onClick={() => setFilter("hoje")}
          />
          <Indicator
            label="Tarefas atrasadas"
            short="Atrasadas"
            value={data.indicators.overdueTasks}
            icon={AlertTriangle}
            tone={data.indicators.overdueTasks > 0 ? "danger" : "neutral"}
            onClick={() => setFilter("atrasadas")}
          />
          <Indicator
            label="Tarefas abertas"
            short="Abertas"
            value={data.indicators.openTasks}
            icon={ClipboardList}
            tone="neutral"
            to="/tarefas"
            search={{ tab: "tarefas" as const }}
          />
          <Indicator
            label="Documentos com falha"
            short="Falhas"
            value={data.indicators.failedDocuments}
            icon={FileText}
            tone={data.indicators.failedDocuments > 0 ? "danger" : "neutral"}
            onClick={() => setFilter("falhas")}
          />
        </div>
      )}

      {!cockpitQuery.isError && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(20rem,1fr)] xl:items-start">
          <section className="jm-list" aria-labelledby="priorities">
            <header>
              <h2 id="priorities">Prioridades</h2>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Filtrar prioridades · ${labels[filter]}`}
                    className="inline-flex min-h-11 items-center gap-2 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    <ListFilter className="size-4" /> {labels[filter]}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44 rounded-xl">
                  <DropdownMenuRadioGroup
                    value={filter}
                    onValueChange={(v) => setFilter(v as typeof filter)}
                  >
                    {(Object.keys(labels) as Array<keyof typeof labels>).map((f) => (
                      <DropdownMenuRadioItem className="min-h-11" key={f} value={f}>
                        {labels[f]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </header>

            {!data ? (
              <Skeleton className="h-36" />
            ) : !priorities.length ? (
              <p className="jm-empty">
                {filter === "tudo" ? "Nenhuma prioridade pendente." : "Nenhum item neste filtro."}
              </p>
            ) : (
              <ul>
                {priorities.slice(0, expanded ? undefined : 4).map((item) => {
                  const Icon = KIND_ICON[item.kind];
                  const danger = item.state === "overdue" || item.state === "failed";
                  const when = item.at ? dateLabel(item.at, item.kind !== "task") : null;
                  return (
                    <li key={item.id} className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-semibold leading-5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5",
                              danger ? "text-destructive" : "text-muted-foreground",
                            )}
                          >
                            <Icon className="size-3.5" />
                            {item.state === "overdue"
                              ? "Em atraso"
                              : item.state === "today"
                                ? "Hoje"
                                : item.state === "failed"
                                  ? "Falha na leitura"
                                  : item.state === "queued"
                                    ? "Na fila"
                                    : item.state === "processing"
                                      ? "Em processamento"
                                      : KIND_LABEL[item.kind]}
                          </span>
                          {when && when !== "Hoje" && (
                            <span className="font-medium text-muted-foreground">
                              {when.replace(/^Hoje, /, "")}
                            </span>
                          )}
                          {scope === "org" && item.ownerName && (
                            <span className="truncate text-muted-foreground">{item.ownerName}</span>
                          )}
                        </div>
                        <p className="jm-row-title">{item.title}</p>
                        {item.caseId && item.caseTitle ? (
                          <Link
                            className="jm-case-link"
                            to="/assistencias/$caseId"
                            params={{ caseId: item.caseId }}
                          >
                            {normalizeTitle(item.caseTitle)}
                            <ArrowUpRight className="inline size-3.5" />
                          </Link>
                        ) : item.clientName ? (
                          <p className="text-xs text-muted-foreground">{item.clientName}</p>
                        ) : null}
                        {item.reason && (
                          <p className="mt-1 break-words text-[13px] text-destructive">
                            {item.reason}
                          </p>
                        )}
                      </div>
                      {item.kind === "task" ? (
                        <button
                          title="Concluir tarefa"
                          aria-label={`Concluir tarefa · ${item.title}`}
                          className="jm-row-action"
                          onClick={() => void completeTask(item)}
                        >
                          <Check aria-hidden />
                          <span>Concluir</span>
                        </button>
                      ) : item.kind === "document" && item.state === "failed" ? (
                        <button
                          title="Reprocessar"
                          aria-label={`Reprocessar · ${item.title}`}
                          className="jm-row-action"
                          onClick={() => void reprocess(item.id.replace(/^document-/, ""))}
                        >
                          <RotateCcw aria-hidden />
                          <span>Reprocessar</span>
                        </button>
                      ) : item.kind === "event" ? (
                        <Link
                          to="/tarefas"
                          search={{ tab: "agenda" }}
                          className="jm-row-action"
                          aria-label="Abrir na agenda"
                        >
                          <ChevronRight />
                          <span>Agenda</span>
                        </Link>
                      ) : item.caseId ? (
                        <Link
                          to="/assistencias/$caseId"
                          params={{ caseId: item.caseId }}
                          className="jm-row-action"
                          aria-label="Abrir caso"
                        >
                          <ChevronRight />
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {priorities.length > 4 && (
              <button
                className="w-full border-t border-border/60 py-3 text-[13px] font-semibold text-primary"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Mostrar menos" : `Ver mais ${priorities.length - 4}`}
              </button>
            )}
          </section>

          <section className="jm-list" aria-labelledby="next-seven">
            <header>
              <h2 id="next-seven">Próximos 7 dias</h2>
              <Link
                to="/tarefas"
                search={{ tab: "agenda" }}
                className="flex min-h-11 items-center gap-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
              >
                Agenda <ArrowUpRight className="size-4" />
              </Link>
            </header>
            {!data ? (
              <Skeleton className="h-36" />
            ) : !data.agenda.length ? (
              <p className="jm-empty">Nenhum compromisso nos próximos 7 dias.</p>
            ) : (
              <ul>
                {data.agenda.slice(0, 6).map((a) => (
                  <li key={a.id} className="flex items-start gap-4">
                    <time dateTime={a.at} className="w-10 shrink-0 text-center leading-tight">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {new Date(a.at)
                          .toLocaleDateString("pt-BR", { weekday: "short" })
                          .replace(".", "")}
                      </span>
                      <span className="text-xl font-semibold tabular-nums">
                        {String(new Date(a.at).getDate()).padStart(2, "0")}
                      </span>
                    </time>
                    <div className="min-w-0 flex-1 border-l border-border pl-4">
                      <Link
                        to="/tarefas"
                        search={{ tab: "agenda" }}
                        className="jm-row-title hover:underline"
                      >
                        {a.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted-foreground">
                        <span>
                          {a.allDayish
                            ? "Tarefa"
                            : new Date(a.at).toLocaleTimeString("pt-BR", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                        </span>
                        {a.caseId && a.caseTitle && (
                          <Link
                            className="truncate hover:underline"
                            to="/assistencias/$caseId"
                            params={{ caseId: a.caseId }}
                          >
                            {normalizeTitle(a.caseTitle)}
                          </Link>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Processamento — só aparece quando há trabalho ou falha */}
      {data &&
      (data.processing.failed.length > 0 ||
        data.processing.running > 0 ||
        data.processing.queued > 0) ? (
        <section className="space-y-3">
          <h2 className="font-heading text-section-title">Processamento</h2>
          {data.processing.failed.length > 0 ? (
            <ul className="divide-y divide-destructive/20 rounded-lg border border-destructive/40 bg-destructive/5">
              {data.processing.failed.map((f) => (
                <li key={f.documentId} className="flex flex-wrap items-center gap-3 p-4">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-medium [overflow-wrap:anywhere]">{f.filename}</p>
                    <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                      {f.caseTitle ? normalizeTitle(f.caseTitle) : "Sem caso vinculado"}
                      {f.reason ? ` · ${f.reason}` : ""}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-10"
                    onClick={() => void reprocess(f.documentId)}
                  >
                    Reprocessar
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-base text-muted-foreground">
              {data.processing.running > 0 && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              )}
              {data.processing.running} em leitura · {data.processing.queued} na fila
            </p>
          )}
        </section>
      ) : null}

      {/* Casos em andamento */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-section-title">Casos em andamento</h2>
          <Button variant="ghost" size="sm" className="min-h-10" asChild>
            <Link to="/assistencias">Ver todos</Link>
          </Button>
        </div>
        {cockpitQuery.isError ? null : cockpitQuery.isLoading || !data ? (
          <Skeleton className="h-40 w-full rounded-lg" />
        ) : data.cases.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
            <p className="text-base text-muted-foreground">
              Nenhum caso ativo {scope === "mine" ? "atribuído a você" : "no escritório"}.
            </p>
            {hasOrgPermission("cases.create") && (
              <Button size="sm" className="min-h-10" asChild>
                <Link to="/assistencias/nova">
                  <FolderKanban className="mr-2 h-4 w-4" /> Criar caso
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {data.cases.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <Link
                    to="/assistencias/$caseId"
                    params={{ caseId: c.id }}
                    className="text-base font-medium underline-offset-2 hover:underline [overflow-wrap:anywhere]"
                  >
                    {normalizeTitle(c.title)}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground [&>span+span]:before:mr-2 [&>span+span]:before:content-['·']">
                    {c.clientName ? <span>{c.clientName}</span> : null}
                    {scope === "org" && c.ownerName ? <span>{c.ownerName}</span> : null}
                    {c.nextDeadlineAt ? (
                      <span>Próximo prazo {dateLabel(c.nextDeadlineAt)}</span>
                    ) : null}
                    {c.openTasks > 0 ? (
                      <span>
                        {c.openTasks} {c.openTasks === 1 ? "pendência" : "pendências"}
                      </span>
                    ) : null}
                    {c.lastActivityAt ? (
                      <span>Atividade {dateLabel(c.lastActivityAt, false)}</span>
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {c.overdueTasks > 0 ? (
                      <Badge variant="outline" className="border-0 px-0 text-xs text-destructive">
                        {c.overdueTasks} {c.overdueTasks === 1 ? "atrasada" : "atrasadas"}
                      </Badge>
                    ) : null}
                    {c.failedDocuments > 0 ? (
                      <Badge variant="outline" className="border-0 px-0 text-xs text-destructive">
                        {c.failedDocuments} {c.failedDocuments === 1 ? "documento" : "documentos"}{" "}
                        com falha
                      </Badge>
                    ) : null}
                    {c.processingDocuments > 0 ? (
                      <Badge variant="secondary" className="text-xs">
                        {c.processingDocuments} em processamento ou na fila
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0 [&_button]:whitespace-nowrap">
                  <Button size="sm" variant="outline" className="min-h-10" asChild>
                    <Link to="/assistencias/$caseId" params={{ caseId: c.id }}>
                      Abrir caso
                    </Link>
                  </Button>
                  {hasOrgPermission("ai.use") && (
                    <Button size="sm" variant="ghost" className="min-h-10" asChild>
                      <Link
                        to="/assistencias/$caseId"
                        params={{ caseId: c.id }}
                        search={{ tab: "jurismind" }}
                      >
                        <BrainCircuit className="mr-2 h-4 w-4" /> Analisar
                      </Link>
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Documentos recentes (não é um feed de auditoria) */}
      {data && data.recentDocuments.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-section-title">Documentos recentes</h2>
            <Button variant="ghost" size="sm" className="min-h-10" asChild>
              <Link to="/documentos">Ver biblioteca</Link>
            </Button>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {data.recentDocuments.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 p-4">
                {d.status === "ready" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium [overflow-wrap:anywhere]">{d.filename}</p>
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {d.authorName ? `${d.authorName} · ` : ""}
                    {d.caseTitle ? `${normalizeTitle(d.caseTitle)} · ` : ""}
                    {dateLabel(d.createdAt)}
                  </p>
                </div>
                {d.caseId ? (
                  <Button size="sm" variant="ghost" className="min-h-10" asChild>
                    <Link
                      to="/assistencias/$caseId"
                      params={{ caseId: d.caseId }}
                      search={{ tab: "documentos" }}
                    >
                      Abrir
                    </Link>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Indicator({
  label,
  short,
  value,
  icon: Icon,
  tone,
  onClick,
  to,
  search,
}: {
  label: string;
  short: string;
  value: number;
  icon: typeof CalendarClock;
  tone: "neutral" | "attention" | "danger";
  onClick?: () => void;
  to?: "/tarefas";
  search?: { tab: "tarefas" };
}) {
  const content = (
    <>
      <span className={cn("jm-stat-value", tone === "danger" && "text-destructive")}>{value}</span>
      <span className="jm-stat-label">
        <Icon className="hidden size-4 shrink-0 md:inline" aria-hidden />
        <span className="hidden md:inline">{label}</span>
        <span className="md:hidden">{short}</span>
      </span>
    </>
  );
  const classes = "jm-stat";
  if (to) {
    return (
      <Link to={to} search={search} className={classes} aria-label={`${label}: ${value}`}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={classes} aria-label={`${label}: ${value}`}>
      {content}
    </button>
  );
}

/**
 * "Enviar documentos" precisa saber para qual caso o arquivo vai.
 * Aqui o usuário escolhe o caso e segue para a aba real de documentos dele.
 */
function UploadCasePicker({
  cases,
  open,
  setOpen,
  canCreate,
}: {
  cases: Array<{ id: string; title: string }>;
  open: boolean;
  setOpen: (v: boolean) => void;
  canCreate: boolean;
}) {
  const [term, setTerm] = useState("");
  const filtered = cases.filter((c) =>
    c.title.toLocaleLowerCase("pt-BR").includes(term.toLocaleLowerCase("pt-BR")),
  );

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar documentos</DialogTitle>
            <DialogDescription>
              Escolha o caso que vai receber os arquivos. Você segue direto para o envio.
            </DialogDescription>
          </DialogHeader>
          {cases.length === 0 ? (
            <div className="space-y-3">
              <p className="text-base text-muted-foreground">Nenhum caso disponível para envio.</p>
              {canCreate && (
                <Button className="min-h-10" asChild onClick={() => setOpen(false)}>
                  <Link to="/assistencias/nova">
                    <Plus className="mr-2 h-4 w-4" /> Criar novo caso
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <Input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Buscar caso pelo nome"
                aria-label="Buscar caso"
              />
              <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border">
                {filtered.slice(0, 40).map((c) => (
                  <li key={c.id}>
                    <Link
                      to="/assistencias/$caseId"
                      params={{ caseId: c.id }}
                      search={{ tab: "documentos" }}
                      onClick={() => setOpen(false)}
                      className="block min-h-11 px-3 py-3 text-base hover:bg-muted"
                    >
                      {normalizeTitle(c.title)}
                    </Link>
                  </li>
                ))}
                {filtered.length === 0 ? (
                  <li className="px-3 py-3 text-base text-muted-foreground">
                    Nenhum caso encontrado.
                  </li>
                ) : null}
              </ul>
              {canCreate && (
                <Button
                  variant="outline"
                  className="min-h-10 w-full"
                  asChild
                  onClick={() => setOpen(false)}
                >
                  <Link to="/assistencias/nova">
                    <Plus className="mr-2 h-4 w-4" /> Criar novo caso
                  </Link>
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
