import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Microscope,
  Calculator,
  FileCheck2,
  FileSignature,
  Landmark,
  ShieldCheck,
  Briefcase,
  ArrowRight,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAccess } from "@/hooks/use-access";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listB2bCatalog,
  listMyB2bRequests,
  B2B_REQUEST_STATUSES,
  B2B_REQUEST_STATUS_LABEL,
  type B2bRequestStatus,
} from "@/lib/b2b-services.functions";

export const STATUS_FILTER_VALUES = ["todos", ...B2B_REQUEST_STATUSES] as const;
type StatusFilter = (typeof STATUS_FILTER_VALUES)[number];

const searchSchema = z.object({
  q: fallback(z.string(), "").default(""),
  status: fallback(z.enum(STATUS_FILTER_VALUES), "todos").default("todos"),
});
type SearchParams = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_authenticated/contratar-b2b/")({
  validateSearch: zodValidator(searchSchema),
  component: HireB2bIndex,
});

const ICONS: Record<string, LucideIcon> = {
  Microscope,
  Calculator,
  FileCheck2,
  FileSignature,
  Landmark,
  ShieldCheck,
  Briefcase,
};

const STATUS_COLOR: Record<B2bRequestStatus, string> = {
  novo: "bg-surface-3 text-foreground",
  em_analise: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  proposta_enviada: "bg-surface-3 text-foreground",
  aceita: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  recusada: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  cancelada: "bg-muted text-muted-foreground",
  concluido: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function HireB2bIndex() {
  const { hasOrgPermission, organization } = useAccess();
  const canRequest = hasOrgPermission("services.request");
  const catalogFn = useServerFn(listB2bCatalog);
  const mineFn = useServerFn(listMyB2bRequests);
  const { q, status } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const {
    data: catalog = [],
    isLoading: loadingCatalog,
    isError: catalogError,
    refetch: reloadCatalog,
  } = useQuery({
    queryKey: ["b2b-catalog"],
    queryFn: () => catalogFn(),
  });
  const {
    data: mineData,
    isLoading: loadingMine,
    isError: mineError,
    refetch: reloadMine,
  } = useQuery({
    queryKey: ["b2b-my-requests", organization?.id],
    queryFn: () => mineFn({ data: { limit: 50, offset: 0 } }),
  });
  const mine = useMemo(() => mineData?.items ?? [], [mineData]);

  // Debounce local input into URL search param
  const [qLocal, setQLocal] = useState(q);
  useEffect(() => {
    setQLocal(q);
  }, [q]);
  useEffect(() => {
    if (qLocal === q) return;
    const t = setTimeout(() => {
      navigate({
        search: (prev: SearchParams) => ({ ...prev, q: qLocal }),
        replace: true,
      });
    }, 150);
    return () => clearTimeout(t);
  }, [qLocal, q, navigate]);

  const filtered = useMemo(() => {
    const nq = normalize(qLocal);
    return mine.filter((r) => {
      if (status !== "todos" && r.status !== status) return false;
      if (nq && !normalize(r.title).includes(nq)) return false;
      return true;
    });
  }, [mine, qLocal, status]);

  const hasFilter = status !== "todos" || qLocal.trim() !== "";

  const clearFilters = () => {
    setQLocal("");
    navigate({
      search: (prev: SearchParams) => ({ ...prev, q: "", status: "todos" as const }),
      replace: true,
    });
  };

  return (
    <div className="space-y-8">
      <header className="max-w-3xl space-y-3">
        <h1 className="text-page-title text-[var(--ink)] [overflow-wrap:anywhere]">Consultoria B2B</h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          A B2B Consulting apoia o escritório em questões de engenharia, contabilidade e finanças.
          Os serviços técnicos têm escopo e honorários próprios, separados da assinatura do
          JurisMind.
        </p>
      </header>
      <section className="space-y-3">
        <h2 className="text-section-title">Serviços técnicos</h2>
        {!canRequest && (
          <p className="text-sm text-muted-foreground">
            Para solicitar uma proposta, peça a um administrador do escritório que libere essa
            permissão.
          </p>
        )}
        {loadingCatalog ? (
          <p role="status">Carregando serviços…</p>
        ) : catalogError ? (
          <p role="alert">
            Não foi possível carregar os serviços.{" "}
            <Button variant="link" onClick={() => void reloadCatalog()}>
              Tentar novamente
            </Button>
          </p>
        ) : !catalog.length ? (
          <p>Nenhum serviço disponível no momento.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {catalog.map((s) => {
              const Icon = ICONS[s.icon] ?? Briefcase;
              return (
                <li key={s.slug} className="flex items-start gap-3 py-5 sm:gap-4">
                  <Icon className="mt-0.5 size-5 shrink-0 text-[var(--jm-action)]" aria-hidden />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                    <div className="max-w-3xl">
                      <h3 className="text-[15px] font-semibold">{s.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        {s.description}
                      </p>
                    </div>
                    {canRequest && (
                      <Link
                        className="inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-semibold text-[var(--jm-action)] hover:underline"
                        aria-label={`Solicitar proposta de ${s.title}`}
                        to="/contratar-b2b/solicitar"
                        search={{ service: s.slug }}
                      >
                        Solicitar proposta <ArrowRight className="size-4" />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Separator />

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Minhas solicitações</h2>
          <p className="text-sm text-muted-foreground">
            Acompanhe os pedidos de proposta que você enviou à B2B neste escritório.
          </p>
        </div>

        {mine.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={qLocal}
                onChange={(e) => setQLocal(e.target.value)}
                placeholder="Buscar por título…"
                className="pl-9"
                aria-label="Buscar solicitações por título"
              />
            </div>
            <Select
              value={status}
              onValueChange={(v) =>
                navigate({
                  search: (prev: SearchParams) => ({
                    ...prev,
                    status: v as (typeof STATUS_FILTER_VALUES)[number],
                  }),
                  replace: true,
                })
              }
            >
              <SelectTrigger className="sm:w-56" aria-label="Filtrar por status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os status</SelectItem>
                {B2B_REQUEST_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {B2B_REQUEST_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasFilter && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="sm:w-auto">
                <X className="mr-1 h-4 w-4" />
                Limpar
              </Button>
            )}
          </div>
        )}

        {mine.length > 0 && (
          <div className="text-xs text-muted-foreground" role="status" aria-live="polite">
            Exibindo {filtered.length} de {mine.length}{" "}
            {mine.length === 1 ? "solicitação" : "solicitações"}
          </div>
        )}

        {loadingMine ? (
          <p role="status">Carregando solicitações…</p>
        ) : mineError ? (
          <p role="alert">
            Não foi possível carregar as solicitações.{" "}
            <Button variant="link" onClick={() => void reloadMine()}>
              Tentar novamente
            </Button>
          </p>
        ) : mine.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Você ainda não enviou solicitações neste escritório.
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground space-y-3">
              <p>Nenhuma solicitação corresponde aos filtros aplicados.</p>
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Limpar filtros
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {filtered.map((r) => (
              <Card key={r.id} className="hover:border-primary/50 transition-colors">
                <Link
                  to="/contratar-b2b/$requestId"
                  params={{ requestId: r.id }}
                  className="block p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="font-medium truncate">{r.title}</div>
                      <div className="text-xs text-muted-foreground">
                        Aberta em{" "}
                        {format(parseISO(r.created_at), "dd 'de' MMM 'de' yyyy", {
                          locale: ptBR,
                        })}
                      </div>
                    </div>
                    <Badge className={STATUS_COLOR[r.status]}>
                      {B2B_REQUEST_STATUS_LABEL[r.status]}
                    </Badge>
                  </div>
                </Link>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
