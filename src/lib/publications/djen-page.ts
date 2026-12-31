import { z } from "zod";
import { parseOab, period, radarNoticeKey, toRadarItem } from "./radar";

const str = z
  .string()
  .nullish()
  .transform((v) => v ?? undefined);
const num = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => v ?? undefined);
const attorney = z.object({ numero_oab: num, uf_oab: str, numeroOab: num, ufOab: str });
const notice = z.object({
  id: num,
  numero_processo: str,
  numeroprocessocommascara: str,
  siglaTribunal: str,
  nomeOrgao: str,
  nomeClasse: str,
  tipoComunicacao: str,
  texto: str,
  data_disponibilizacao: str,
  dataDisponibilizacao: str,
  link: str,
  hash: str,
  destinatarioadvogados: z
    .array(attorney.extend({ advogado: attorney.nullish().transform((v) => v ?? undefined) }))
    .nullish()
    .transform((v) => v ?? undefined),
});
const envelope = z.object({
  items: z.array(z.unknown()).max(1000),
  status: str,
  count: num,
  pagina: z.unknown().optional(),
  page: z.unknown().optional(),
});

export function djenQuery(oab: string, days: number, end: string, page: number) {
  const reg = parseOab(oab);
  if (!reg || !Number.isInteger(page) || page < 1 || page > 1000)
    throw new Error("Confira a inscrição, a UF e a página.");
  const range = period(end, days);
  const query = new URLSearchParams({
    numeroOab: reg.number,
    ufOab: reg.uf,
    dataDisponibilizacaoInicio: range.start,
    dataDisponibilizacaoFim: range.end,
    pagina: String(page),
    itensPorPagina: "100",
  });
  return { reg, range, page, url: "https://comunicaapi.pje.jus.br/api/v1/comunicacao?" + query };
}
export function parseDjenPage(
  raw: unknown,
  query: ReturnType<typeof djenQuery>,
  localFile = false,
) {
  const result = envelope.safeParse(raw);
  if (!result.success || /erro|fail/i.test(result.data.status ?? ""))
    throw new Error("O DJEN não retornou uma lista válida. Tente outra vez.");
  const { items: rows, count } = result.data;
  const { reg, range, page } = query;
  // A fonte pode não informar a página no envelope. Não invente uma confirmação
  // de procedência; a página informada pelo usuário permanece declarada.
  const declared = [result.data.pagina, result.data.page].filter(
    (v) =>
      (typeof v === "number" || typeof v === "string") && /^\d+$/.test(String(v)) && Number(v) > 0,
  );
  if (localFile && declared.some((v) => Number(v) !== page))
    throw new Error("A página informada não corresponde à página declarada no arquivo do DJEN.");
  const items = rows.flatMap((row) => {
    const parsed = notice.safeParse(row);
    if (!parsed.success) return [];
    const item = toRadarItem(parsed.data, reg, range);
    if (!item || (localFile && !item.confirmed)) return [];
    return [item];
  });
  const total = count !== undefined && /^\d+$/.test(String(count)) ? Number(count) : null;
  if (rows.length === 0 && total && page === 1)
    throw new Error("O DJEN indicou resultados, mas não enviou as publicações.");
  return {
    items,
    total,
    more: rows.length > 0 && (total == null ? rows.length === 100 : page * 100 < total),
    excluded: rows.length - items.length,
    range,
    checkedAt: new Date().toISOString(),
    page,
    pageConfirmedByFile: localFile && declared.length > 0,
  };
}

export type DjenPage = ReturnType<typeof parseDjenPage>;
export type LocalDjenPage = { filename: string; result: DjenPage };

function selectionSignature(p: DjenPage) {
  return JSON.stringify({
    page: p.page,
    pageConfirmedByFile: p.pageConfirmedByFile,
    range: p.range,
    items: [...p.items].sort((a, b) => radarNoticeKey(a).localeCompare(radarNoticeKey(b))),
    excluded: p.excluded,
    total: p.total,
  });
}

/** Acrescenta o resultado de um arquivo, não sobrescreve páginas anteriores.
 * Não presume que a página foi conferida no portal nem que todos os resultados foram obtidos.
 */
export function appendLocalDjenPage(previous: LocalDjenPage[], incoming: LocalDjenPage) {
  if (
    previous.some(
      (p) =>
        p.result.range.start !== incoming.result.range.start ||
        p.result.range.end !== incoming.result.range.end,
    )
  )
    throw new Error("O arquivo pertence a outro período da consulta.");
  if (previous.some((p) => selectionSignature(p.result) === selectionSignature(incoming.result))) {
    return previous;
  }
  if (
    previous.length >= 100 ||
    previous.reduce((sum, p) => sum + p.result.items.length, incoming.result.items.length) > 10000
  )
    throw new Error(
      "Limite de arquivos ou registros locais por consulta. Exporte ou limpe os resultados.",
    );
  return [...previous, { filename: incoming.filename.slice(0, 160), result: incoming.result }];
}

export function radarProvenance(remote: DjenPage[], local: LocalDjenPage[]) {
  const sources = new Map<string, Set<string>>();
  const add = (p: DjenPage, label: string) => {
    for (const item of p.items) {
      const key = radarNoticeKey(item);
      const entries = sources.get(key) ?? new Set<string>();
      entries.add(label);
      sources.set(key, entries);
    }
  };
  for (const p of remote) add(p, "DJEN consultado · p. " + p.page);
  for (const { filename, result } of local)
    add(
      result,
      "Arquivo local " +
        filename +
        " · p. " +
        result.page +
        (result.pageConfirmedByFile ? " declarada no arquivo" : " informada pelo usuário"),
    );
  return sources;
}

export async function requestDjen(query: ReturnType<typeof djenQuery>, signal?: AbortSignal) {
  const response = await fetch(query.url, {
    headers: { Accept: "application/json" },
    signal: signal ?? AbortSignal.timeout(18000),
    redirect: "error",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
  if (response.status === 429)
    throw new Error("O DJEN atingiu o limite de consultas. Aguarde antes de repetir.");
  if (!response.ok)
    throw new Error("Consulta ao DJEN indisponível (HTTP " + response.status + ").");
  return parseDjenPage(await response.json().catch(() => null), query);
}
