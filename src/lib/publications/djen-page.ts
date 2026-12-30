import { z } from "zod";
import { parseOab, period, toRadarItem } from "./radar";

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
const envelope = z.object({ items: z.array(z.unknown()).max(1000), status: str, count: num });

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
  };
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
