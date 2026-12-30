import { parseOab, period, toRadarItem, type Notice } from "./radar";

export async function findDjenCases(oab: string, days: number, end: string, page: number) {
  const reg = parseOab(oab);
  if (!reg) throw new Error("Informe a inscrição e a UF da OAB no seu perfil.");
  const range = period(end, days);
  const query = new URLSearchParams({
    numeroOab: reg.number,
    ufOab: reg.uf,
    dataDisponibilizacaoInicio: range.start,
    dataDisponibilizacaoFim: range.end,
    pagina: String(page),
    itensPorPagina: "100",
  });
  let response: Response;
  try {
    response = await fetch("https://comunicaapi.pje.jus.br/api/v1/comunicacao?" + query, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(18000),
      redirect: "error",
    });
  } catch {
    throw new Error("O DJEN não respondeu. Aguarde um momento e tente novamente.");
  }
  if (response.status === 429)
    throw new Error("O DJEN atingiu o limite de consultas. Aguarde antes de repetir.");
  if (!response.ok)
    throw new Error("Consulta ao DJEN indisponível (HTTP " + response.status + ").");
  const payload = (await response.json().catch(() => null)) as {
    status?: string;
    items?: Notice[];
    count?: number;
  } | null;
  if (!payload || !Array.isArray(payload.items) || /erro|fail/i.test(payload.status ?? ""))
    throw new Error("O DJEN não retornou uma lista válida. Tente outra vez.");
  const items = payload.items
    .map((r) => toRadarItem(r, reg, range))
    .filter((r): r is NonNullable<typeof r> => !!r);
  const total = typeof payload.count === "number" ? payload.count : null;
  const more =
    payload.items.length > 0 && (total == null ? payload.items.length === 100 : page * 100 < total);
  return {
    items,
    total,
    more,
    excluded: payload.items.length - items.length,
    range,
    checkedAt: new Date().toISOString(),
  };
}
