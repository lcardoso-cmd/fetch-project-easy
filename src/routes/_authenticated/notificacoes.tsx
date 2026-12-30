import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  listNotifications,
  markMentionRead,
  markAllMentionsRead,
  type NotificationItem,
} from "@/lib/notifications.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AtSign,
  CheckCheck,
  ClipboardList,
  FolderOpen,
  Inbox,
  Paperclip,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/notificacoes")({
  component: NotificationsPage,
});

type Filter = "all" | "unread" | "mentions" | "tasks" | "b2b" | "cases" | "direct";

function notifCaseId(n: NotificationItem): string | null {
  if (n.kind === "mention" || n.kind === "task") return n.case_id ?? null;
  return null;
}

function notifTitle(n: NotificationItem): string {
  if (n.kind === "mention") return `${n.author_name} mencionou você`;
  if (n.kind === "task") return n.title;
  return n.summary;
}

function notifPreview(n: NotificationItem): string {
  if (n.kind === "mention") return n.preview || "(sem conteúdo)";
  if (n.kind === "task") return `Tarefa: ${n.status}`;
  return n.detail;
}

function NotifIcon({ n, className }: { n: NotificationItem; className?: string }) {
  if (n.kind === "mention") return <AtSign className={className} />;
  if (n.kind === "task") return <ClipboardList className={className} />;
  if (n.event_kind === "attachment") return <Paperclip className={className} />;
  return <Sparkles className={className} />;
}

function NotificationsPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listNotifications);
  const markOneFn = useServerFn(markMentionRead);
  const markAllFn = useServerFn(markAllMentionsRead);

  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => listFn(),
  });

  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const items = data?.items ?? [];
  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (filter === "unread") return !n.read;
      if (filter === "mentions") return n.kind === "mention";
      if (filter === "tasks") return n.kind === "task";
      if (filter === "b2b") return n.kind === "b2b_event";
      if (filter === "cases") return !!notifCaseId(n);
      if (filter === "direct") return n.kind === "mention" && !n.case_id;
      return true;
    });
  }, [items, filter]);

  const selected = filtered.find((n) => n.id === selectedId) ?? filtered[0] ?? null;

  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });

  const markRead = async (n: NotificationItem) => {
    if (n.kind === "mention" && !n.read) {
      await markOneFn({ data: { mention_id: n.id } });
      refresh();
    }
  };

  const markAll = async () => {
    await markAllFn();
    refresh();
  };

  const filters: { id: Filter; label: string; count?: number }[] = [
    { id: "all", label: "Todas", count: items.length },
    { id: "unread", label: "Não lidas", count: items.filter((i) => !i.read).length },
    { id: "mentions", label: "Menções" },
    { id: "tasks", label: "Tarefas" },
    { id: "b2b", label: "B2B" },
    { id: "cases", label: "Por caso" },
    { id: "direct", label: "Diretas" },
  ];

  return (
    <div className="flex min-h-80 flex-col gap-4 md:h-[calc(100dvh-10rem)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-page-title text-[var(--ink)] [overflow-wrap:anywhere]">Notificações</h1>
          <p className="text-sm text-muted-foreground">
            {data?.unread ?? 0} não lidas
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={markAll}>
          <CheckCheck className="mr-2 h-4 w-4" />
          Marcar todas como lidas
        </Button>
      </div>

      <div className="jm-tabs-list">
        {filters.map((f) => (
          <Button
            key={f.id}
            size="sm"
            variant="ghost" aria-pressed={filter === f.id} data-state={filter === f.id ? "active" : "inactive"} className="jm-tab-button"
            onClick={() => { setSelectedId(null); setFilter(f.id); }}
          >
            {f.label}
            {typeof f.count === "number" && (
              <Badge variant="secondary" className="ml-2">
                {f.count}
              </Badge>
            )}
          </Button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-[minmax(16rem,1fr)_minmax(0,1.4fr)]">
        <div className={cn("overflow-y-auto rounded-md border bg-card",selectedId && selected && "hidden md:block")}>
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
              <Inbox className="h-8 w-8" />
              Nenhuma notificação
            </div>
          ) : (
            <ul className="divide-y">
              {filtered.map((n) => (
                <li key={`${n.kind}-${n.id}`}>
                  <button
                    onClick={() => {
                      setSelectedId(n.id);
                      markRead(n);
                    }}
                    className={cn(
                      "flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-accent",
                      selected?.id === n.id && "bg-accent",
                      !n.read && "font-medium",
                    )}
                  >
                    <div className="mt-0.5 text-muted-foreground">
                      <NotifIcon n={n} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm">{notifTitle(n)}</span>
                        {!n.read && (
                          <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-primary" />
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {notifPreview(n)}
                      </p>
                      <p className="mt-0.5 text-2xs text-muted-foreground">
                        {new Date(n.created_at).toLocaleString("pt-BR")}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={cn("overflow-y-auto rounded-md border bg-card p-4 sm:p-6",(!selectedId || !selected) && "hidden md:block")}>
          <Button className="mb-3 md:hidden" size="sm" variant="ghost" onClick={()=>setSelectedId(null)}>← Notificações</Button>
          {!selected ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Selecione uma notificação
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <NotifIcon n={selected} className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">{notifTitle(selected)}</h2>
                {!selected.read && <Badge>Não lida</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">
                {new Date(selected.created_at).toLocaleString("pt-BR")}
              </p>

              {selected.kind === "mention" ? (
                <div className="rounded-md border bg-muted/30 p-4 text-sm whitespace-pre-wrap">
                  {selected.preview || "(sem conteúdo)"}
                </div>
              ) : selected.kind === "task" ? (
                <div className="space-y-2 text-sm">
                  <div>
                    Status: <Badge variant="secondary">{selected.status}</Badge>
                  </div>
                  {selected.due_date && (
                    <div>
                      Vencimento:{" "}
                      {new Date(selected.due_date).toLocaleDateString("pt-BR")}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 text-sm">
                  <div className="text-muted-foreground">Pedido:</div>
                  <div className="font-medium">{selected.request_title}</div>
                  <div className="text-muted-foreground">{selected.detail}</div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                {notifCaseId(selected) && (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      to="/assistencias/$caseId"
                      params={{ caseId: notifCaseId(selected)! }}
                    >
                      <FolderOpen className="mr-2 h-4 w-4" />
                      Abrir caso
                    </Link>
                  </Button>
                )}
                {selected.kind === "mention" && (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/conversas">Ir para a conversa</Link>
                  </Button>
                )}
                {selected.kind === "task" && (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/tarefas">Ver tarefas</Link>
                  </Button>
                )}
                {selected.kind === "b2b_event" && (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      to="/contratar-b2b/$requestId"
                      params={{ requestId: selected.request_id }}
                    >
                      Abrir pedido B2B
                    </Link>
                  </Button>
                )}
                {selected.kind === "mention" && !selected.read && (
                  <Button size="sm" onClick={() => markRead(selected)}>
                    Marcar como lida
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
