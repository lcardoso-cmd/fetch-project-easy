import {
  appendLocalDjenPage,
  djenQuery,
  parseDjenPage,
  radarProvenance,
  requestDjen,
  type LocalDjenPage,
} from "@/lib/publications/djen-page";
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, RefreshCw, Loader2, ArrowUpRight, Search } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { useAccess } from "@/hooks/use-access";
import { getRadarPage, saveRadarOab } from "@/lib/radar.functions";
import { getCases } from "@/lib/cases.functions";
import {
  groupNotices,
  radarNoticeKey,
  parseOab,
  displayCnj,
  exactCnj,
  brDate,
  states,
} from "@/lib/publications/radar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const formatDate = (date: string) => date.split("-").reverse().join("/");
const selectStyle =
  "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base sm:text-sm";

export function ProcessRadar() {
  const profile = useProfile();
  const [edit, setEdit] = useState(false);
  const current = parseOab(profile.data?.oab_number);
  if (profile.isLoading) return <p role="status">Consultando o perfil…</p>;
  if (profile.isError || !profile.data)
    return (
      <p role="alert">
        Não foi possível abrir seu perfil.{" "}
        <button className="underline" onClick={() => void profile.refetch()}>
          Tentar novamente
        </button>
      </p>
    );
  if (!current || edit)
    return (
      <Registration
        initial={profile.data.oab_number}
        canCancel={!!current}
        done={() => setEdit(false)}
      />
    );
  return (
    <Results
      key={profile.data.id + current.key}
      registration={current.key}
      userId={profile.data.id}
      edit={() => setEdit(true)}
    />
  );
}

function Registration({
  initial,
  canCancel,
  done,
}: {
  initial: string | null;
  canCancel: boolean;
  done: () => void;
}) {
  const reg = parseOab(initial);
  const [number, setNumber] = useState(reg?.number ?? initial?.match(/^[0-9.]+$/)?.[0] ?? "");
  const [uf, setUf] = useState(reg?.uf ?? "");
  const qc = useQueryClient();
  const save = useServerFn(saveRadarOab);
  const mutation = useMutation({
    mutationFn: () => save({ data: { number, uf } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["profile"] });
      done();
    },
  });
  return (
    <section className="rounded-xl border bg-card p-5 md:p-7">
      <h2 className="text-xl">
        {canCancel ? "Alterar inscrição" : "Consulte os processos pela sua OAB"}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Salve a inscrição no perfil. Ao abrir o Radar, o JurisMind consultará o DJEN com seu número
        e sua UF, sem usar créditos de IA.
      </p>
      {initial && !reg && (
        <p className="mt-3 text-sm">
          Confira a inscrição do perfil e informe o número e a seccional separadamente.
        </p>
      )}
      <form
        className="mt-5 grid max-w-xl grid-cols-[minmax(0,1fr)_6rem] items-end gap-3 sm:grid-cols-[1fr_6rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (parseOab(number, uf) && !mutation.isPending) mutation.mutate();
        }}
      >
        <div className="min-w-0 space-y-2">
          <Label htmlFor="radar-oab">Número da OAB</Label>
          <Input
            id="radar-oab"
            className="h-11 text-base"
            required
            inputMode="numeric"
            maxLength={10}
            pattern="[0-9.]+"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="Ex. 123456"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="radar-uf">UF</Label>
          <select
            id="radar-uf"
            className={selectStyle}
            value={uf}
            onChange={(e) => setUf(e.target.value)}
            required
          >
            <option value="">UF</option>
            {states.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          className="col-span-full h-11 sm:col-span-1"
          disabled={mutation.isPending || !parseOab(number, uf)}
        >
          Salvar e consultar
        </Button>
      </form>
      {number && uf && !parseOab(number, uf) && (
        <p className="mt-3 text-sm" role="alert">
          Confira o número da inscrição, com até sete dígitos.
        </p>
      )}
      {mutation.error && (
        <p className="mt-3 text-sm" role="alert">
          {mutation.error.message}
        </p>
      )}
      {canCancel && (
        <Button variant="ghost" className="mt-3" disabled={mutation.isPending} onClick={done}>
          Cancelar
        </Button>
      )}
    </section>
  );
}
function Results({
  registration,
  userId,
  edit,
}: {
  registration: string;
  userId: string;
  edit: () => void;
}) {
  const { organization, hasOrgPermission } = useAccess();
  const [days, setDays] = useState<7 | 15 | 30>(30);
  const [date, setDate] = useState(brDate());
  const [filter, setFilter] = useState("");
  const fetchPage = useServerFn(getRadarPage);
  const list = useServerFn(getCases);
  const cases = useQuery({
    queryKey: ["cases", "radar", organization?.id, userId],
    queryFn: () => list(),
    retry: false,
  });
  const today = brDate();
  const enabled = !!date && date <= today && date >= "2020-01-01";
  const [imported, setImported] = useState<{
    key: string;
    pages: LocalDjenPage[];
  } | null>(null);
  const [importError, setImportError] = useState("");
  const [manualPage, setManualPage] = useState<number | null>(null);
  const loadingFile = useRef(false);
  const [fileBusy, setFileBusy] = useState(false);
  const key = registration + "/" + days + "/" + date;
  const localPages = imported?.key === key ? imported.pages : [];
  const hasLocal = localPages.length > 0;
  const q = useInfiniteQuery({
    queryKey: ["radar", organization?.id, userId, registration, days, date],
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      // A fonte pública recebe somente o filtro, sem sessão, cookies ou dados do escritório.
      // Se o navegador não puder ler a resposta (ex. CORS), o servidor consulta pelo perfil.
      const ctrl = new AbortController();
      const cancel = () => ctrl.abort();
      const timer = setTimeout(cancel, 12000);
      signal.addEventListener("abort", cancel);
      try {
        return await requestDjen(djenQuery(registration, days, date, pageParam), ctrl.signal);
      } catch (err) {
        if (signal.aborted || (!(err instanceof TypeError) && !ctrl.signal.aborted)) throw err;
        return fetchPage({ data: { days, end: date, page: pageParam, expected: registration } });
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
      }
    },
    getNextPageParam: (last, pages) => {
      if (!last.more || pages.length >= 1000) return undefined;
      if (
        pages.length > 1 &&
        last.items.length > 0 &&
        last.items.every((i) =>
          pages
            .slice(0, -1)
            .some((p) => p.items.some((t) => radarNoticeKey(t) === radarNoticeKey(i))),
        )
      )
        return undefined;
      return pages.length + 1;
    },
    enabled,
    staleTime: 300000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const remotePages = q.data?.pages ?? [];
  const pages = [...remotePages, ...localPages.map((p) => p.result)];
  const provenances = radarProvenance(remotePages, localPages);
  const chosenPage = manualPage ?? (q.isFetchNextPageError ? remotePages.length + 1 : 1);
  const openFile = async (file: File, page: number) => {
    if (loadingFile.current) return;
    loadingFile.current = true;
    setFileBusy(true);
    setImportError("");
    try {
      if (file.size > 16 * 1024 * 1024)
        throw new Error("Tente uma consulta com período menor. O arquivo excede 16 MB.");
      const parsed = parseDjenPage(
        JSON.parse((await file.text()).replace(/^\uFEFF/, "")),
        djenQuery(registration, days, date, page),
        true,
      );
      if (!parsed.items.length)
        throw new Error(
          "Nenhuma publicação do arquivo confirmou esta OAB e UF no período selecionado.",
        );
      const next = appendLocalDjenPage(localPages, { filename: file.name, result: parsed });
      if (next === localPages) throw new Error("Este arquivo já está incluído na consulta.");
      setFilter("");
      setImported({ key, pages: next });
      setManualPage(Math.min(1000, page + 1));
    } catch (error) {
      setImportError(
        error instanceof SyntaxError
          ? "Selecione a resposta original do DJEN em JSON."
          : error instanceof Error
            ? error.message
            : "Arquivo inválido.",
      );
    } finally {
      loadingFile.current = false;
      setFileBusy(false);
    }
  };
  const [mode, setMode] = useState("all");
  const existing = new Map((cases.data ?? []).map((c) => [exactCnj(c.case_number), c.id]));
  const groups = groupNotices(pages.flatMap((p) => p.items));
  const shown = groups
    .filter(
      (g) =>
        mode === "all" ||
        (mode === "new"
          ? !existing.has(g.cnj) && g.confirmed
          : mode === "known"
            ? existing.has(g.cnj)
            : !g.confirmed),
    )
    .filter((g) =>
      [g.cnj, displayCnj(g.cnj), g.latest.tribunal, g.latest.orgao, g.latest.classe]
        .join(" ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    );
  const last = pages.at(-1);
  const excluded = pages.reduce((s, p) => s + p.excluded, 0);
  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-end gap-3 border-b pb-5">
        <div className="mr-auto w-full sm:w-auto">
          <div className="flex items-center gap-3">
            <h2 className="text-xl">OAB {registration}</h2>
            <button
              className="min-h-10 text-sm text-muted-foreground underline underline-offset-4"
              onClick={edit}
            >
              Alterar
            </button>
          </div>
          <p className="text-sm text-muted-foreground">Consulta gratuita ao DJEN · CNJ</p>
        </div>
        <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] items-end gap-2 sm:flex sm:w-auto">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="radar-days">Período</Label>
            <select
              className={selectStyle}
              id="radar-days"
              value={days}
              onChange={(e) => {
                setFilter("");
                setImported(null);
                setManualPage(null);
                setImportError("");
                setDays(Number(e.target.value) as 7 | 15 | 30);
              }}
            >
              {[7, 15, 30].map((v) => (
                <option key={v} value={v}>
                  {v} dias
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="radar-date">Até</Label>
            <Input
              id="radar-date"
              className="h-11 w-full min-w-0 max-w-full px-2 text-base sm:text-sm"
              type="date"
              min="2020-01-01"
              max={today}
              value={date}
              onChange={(e) => {
                setFilter("");
                setImported(null);
                setManualPage(null);
                setImportError("");
                setDate(e.target.value);
              }}
            />
          </div>
          <Button
            className="col-span-full h-11"
            disabled={!enabled || q.isFetching}
            onClick={() => {
              setImportError("");
              void q.refetch();
            }}
          >
            <RefreshCw className={q.isFetching ? "size-4 animate-spin" : "size-4"} /> Atualizar
          </Button>
        </div>
      </div>
      {!enabled ? (
        <p role="alert">Escolha uma data válida até hoje.</p>
      ) : q.isLoading ? (
        <div role="status" className="flex items-center gap-3 py-6">
          <Loader2 className="size-5 animate-spin" /> Consultando o Diário de Justiça…
        </div>
      ) : null}
      {enabled && q.error && (
        <div className="space-y-3 rounded-lg border bg-card p-4 text-sm">
          <p role="alert">
            {/DJEN/.test(q.error.message)
              ? q.error.message
              : "Não foi possível acessar o DJEN agora."}{" "}
            {remotePages.length
              ? "As páginas já obtidas continuam abaixo."
              : "A consulta automática não foi concluída."}
          </p>
          <p>
            Se você já possui arquivos JSON originais do DJEN, é possível ler várias páginas no
            próprio dispositivo. O arquivo não é enviado ao servidor e somente registros que
            confirmam a sua OAB e UF no período são incluídos.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-36 space-y-1">
              <Label htmlFor="radar-import-page">Página do arquivo</Label>
              <Input
                id="radar-import-page"
                type="number"
                min={1}
                max={1000}
                value={chosenPage}
                onChange={(e) => setManualPage(Number(e.target.value))}
              />
            </div>
            {!/limite|429/.test(q.error.message) &&
              Number.isInteger(chosenPage) &&
              chosenPage >= 1 &&
              chosenPage <= 1000 && (
                <Button asChild variant="outline">
                  <a
                    href={djenQuery(registration, days, date, chosenPage).url}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                  >
                    Abrir consulta no CNJ <ExternalLink />
                  </a>
                </Button>
              )}
            <label className="relative inline-flex cursor-pointer items-center justify-center rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground focus-within:ring-2">
              {fileBusy ? "Lendo arquivo…" : "Ler arquivo do DJEN"}
              <input
                aria-label="Ler arquivo do DJEN"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                type="file"
                accept=".json,application/json,text/plain"
                disabled={
                  fileBusy || !Number.isInteger(chosenPage) || chosenPage < 1 || chosenPage > 1000
                }
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void openFile(file, chosenPage);
                }}
              />
            </label>
          </div>
        </div>
      )}
      {importError && (
        <p className="text-sm" role="alert">
          {importError}
        </p>
      )}
      {hasLocal && (
        <div role="status" className="space-y-2 rounded-lg border p-4 text-sm">
          <p>
            {localPages.length} arquivo(s) local(is) · páginas informadas{" "}
            {[...new Set(localPages.map((p) => p.result.page))].sort((a, b) => a - b).join(", ")}.
            As publicações importadas complementam as consultas existentes, sem comprovar cobertura
            integral ou atualidade. Confira as fontes oficiais antes de cadastrar.
          </p>
          <details>
            <summary>Origem dos arquivos</summary>
            <ul className="mt-2 space-y-1">
              {localPages.map(({ filename, result }, i) => (
                <li key={i}>
                  {filename} · página {result.page}{" "}
                  {result.pageConfirmedByFile ? "declarada no arquivo" : "informada pelo usuário"}
                </li>
              ))}
            </ul>
          </details>
          <Button
            variant="outline"
            onClick={() => {
              setImported(null);
              setManualPage(null);
            }}
          >
            Limpar arquivos locais
          </Button>
        </div>
      )}
      {last && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl">
                {groups.length}{" "}
                {groups.length === 1 ? "processo localizado" : "processos localizados"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {formatDate(last.range.start)} a {formatDate(last.range.end)} ·{" "}
                {hasLocal ? "Última leitura local às" : "Consulta às"}{" "}
                {new Date(last.checkedAt).toLocaleTimeString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
            {groups.length > 0 && (
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <Input
                  aria-label="Filtrar processos"
                  className="h-10 pl-9"
                  placeholder="Número, tribunal ou vara"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </div>
            )}
          </div>
          {groups.length > 0 && cases.isSuccess && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                className="max-w-full rounded-md border bg-background p-2"
                aria-label="Situação do cadastro"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="all">Todos os processos ({groups.length})</option>
                <option value="new">
                  Novos com OAB confirmada (
                  {groups.filter((g) => g.confirmed && !existing.has(g.cnj)).length})
                </option>
                <option value="known">
                  Já cadastrados ({groups.filter((g) => existing.has(g.cnj)).length})
                </option>
                <option value="pending">
                  Conferir inscrição ({groups.filter((g) => !g.confirmed).length})
                </option>
              </select>
              <button
                className="underline min-h-11"
                disabled={!shown.length}
                onClick={async () => {
                  try {
                    const XLSX = await import("xlsx");
                    const wb = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(
                      wb,
                      XLSX.utils.json_to_sheet(
                        shown.map((g) => ({
                          Processo: displayCnj(g.cnj),
                          Tribunal: g.latest.tribunal,
                          Órgão: g.latest.orgao,
                          Data: g.latest.date,
                          Publicações: g.notices.length,
                          OAB: g.confirmed ? "Confirmada" : "Conferir",
                          Cadastro: existing.has(g.cnj) ? "Existente" : "Novo",
                          Origem: [
                            ...new Set(
                              g.notices.flatMap((n) => [
                                ...(provenances.get(radarNoticeKey(n)) ?? []),
                              ]),
                            ),
                          ].join(" | "),
                        })),
                      ),
                      "Radar",
                    );
                    XLSX.writeFile(wb, "Radar-OAB.xlsx");
                  } catch {
                    setImportError("Falha ao gerar planilha do Radar.");
                  }
                }}
              >
                Exportar resultados visíveis
              </button>
            </div>
          )}
          {excluded > 0 && (
            <p className="text-sm text-muted-foreground">
              {excluded} registro(s) fora do período, sem CNJ válido ou com inscrição divergente
              foram descartados.
            </p>
          )}
          {!shown.length && (
            <p className="rounded-xl border bg-card p-5 text-sm">
              {groups.length
                ? "Nenhum processo corresponde ao filtro."
                : excluded
                  ? "Não foi possível vincular as publicações retornadas a esta inscrição."
                  : "O DJEN não retornou publicações para esta OAB no período. Experimente outra data."}
            </p>
          )}
          <div className="divide-y rounded-xl bg-card">
            {shown.map(({ cnj, latest, notices, confirmed }) => {
              const id = existing.get(cnj);
              return (
                <article
                  key={cnj}
                  className="min-w-0 space-y-3 p-4 [overflow-wrap:anywhere] md:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground">
                        {latest.tribunal} · {formatDate(latest.date)}
                      </p>
                      <h3 className="mt-1 text-base font-semibold tabular-nums">
                        {displayCnj(cnj)}
                      </h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {[latest.classe, latest.orgao].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {id ? (
                      <Button asChild variant="outline">
                        <Link to="/assistencias/$caseId" params={{ caseId: id }}>
                          Abrir caso <ArrowUpRight />
                        </Link>
                      </Button>
                    ) : confirmed && cases.isSuccess && hasOrgPermission("cases.create") ? (
                      <Button variant="outline" asChild>
                        <Link
                          to="/assistencias/nova"
                          search={{
                            radar: cnj,
                            vara: [latest.tribunal, latest.orgao]
                              .filter(Boolean)
                              .join(" · ")
                              .slice(0, 200),
                          }}
                        >
                          Cadastrar caso <ArrowUpRight />
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                  {!confirmed && (
                    <p className="text-sm">
                      A fonte não detalhou a inscrição. Confira a publicação antes de associar o
                      processo.
                    </p>
                  )}
                  <details>
                    <summary className="cursor-pointer py-2 text-sm font-medium text-[var(--jm-reference)]">
                      {notices.length === 1
                        ? "Ver publicação"
                        : "Ver " + notices.length + " publicações"}
                    </summary>
                    {notices.map((n) => (
                      <div key={n.id} className="space-y-2 border-t py-3 text-sm leading-relaxed">
                        <p className="font-medium">
                          {formatDate(n.date)} · {n.kind}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[...(provenances.get(radarNoticeKey(n)) ?? [])].join(" · ")}
                        </p>
                        <p>
                          {n.snippet}
                          {n.snippet.length === 600 ? "…" : ""}
                        </p>
                        {n.link && (
                          <a
                            target="_blank"
                            rel="noopener noreferrer"
                            href={n.link}
                            className="inline-flex items-center gap-2 underline underline-offset-4"
                          >
                            Abrir fonte oficial <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                    ))}
                  </details>
                </article>
              );
            })}
          </div>
          {cases.isError && (
            <p role="alert">
              Não foi possível conferir os casos já cadastrados. Recarregue a página antes de
              cadastrar.
            </p>
          )}
          {!q.error && q.hasNextPage ? (
            <Button
              disabled={q.isFetching}
              variant="outline"
              onClick={() => void q.fetchNextPage()}
            >
              Carregar mais publicações
            </Button>
          ) : last.more || hasLocal ? (
            <p role="alert">
              Consulta parcial. Reduza o período para conferir as demais publicações.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
