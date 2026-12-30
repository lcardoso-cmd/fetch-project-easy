import type { NormalizedPublication } from "../normalize";
import { exactCnj, parseOab } from "../radar";

const DJEN_BASE = "https://comunicaapi.pje.jus.br/api/v1/comunicacao";

type DjenRow = {
  id?: number | string;
  numero_processo?: string;
  siglaTribunal?: string;
  nomeOrgao?: string;
  texto?: string;
  data_disponibilizacao?: string; // YYYY-MM-DD
  link?: string;
};

type DjenResponse = {
  status?: string;
  items?: DjenRow[];
  count?: number;
};

export type DjenParams = {
  /** OAB completa, ex 123456/SP. */
  numeroOab?: string;
  /** Nome do advogado. */
  nomeAdvogado?: string;
  /** Nome da parte. */
  nomeParte?: string;
  /** CNJ. */
  numeroProcesso?: string;
  /** ISO date (YYYY-MM-DD). Padrão: 7 dias atrás. */
  dataDisponibilizacaoInicio?: string;
  dataDisponibilizacaoFim?: string;
  /** Máx. 100. */
  itensPorPagina?: number;
};

function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function buildQuery(p: DjenParams): string {
  const q = new URLSearchParams();
  q.set("dataDisponibilizacaoInicio", p.dataDisponibilizacaoInicio ?? todayISO(-7));
  q.set("dataDisponibilizacaoFim", p.dataDisponibilizacaoFim ?? todayISO(0));
  q.set("itensPorPagina", String(p.itensPorPagina ?? 100));

  if (p.numeroOab) {
    const oab = parseOab(p.numeroOab);
    if (!oab) throw new Error("Informe número e UF da OAB.");
    q.set("numeroOab", oab.number);
    q.set("ufOab", oab.uf);
  }
  if (p.nomeAdvogado) q.set("nomeAdvogado", p.nomeAdvogado);
  if (p.nomeParte) q.set("nomeParte", p.nomeParte);
  if (p.numeroProcesso) q.set("numeroProcesso", p.numeroProcesso.replace(/\D/g, ""));
  return q.toString();
}

export type DjenFetchResult = {
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  error?: string;
  publications: NormalizedPublication[];
};

/**
 * Consulta a API pública do DJEN (CNJ). Sem chave, gratuita.
 * Docs: https://comunicaapi.pje.jus.br/swagger
 */
export async function fetchFromDJEN(params: DjenParams): Promise<DjenFetchResult> {
  const started = Date.now();
  try {
    const url = `${DJEN_BASE}?${buildQuery(params)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    const latency = Date.now() - started;

    if (!res.ok) {
      return {
        ok: false,
        httpStatus: res.status,
        latencyMs: latency,
        error: `DJEN ${res.status}`,
        publications: [],
      };
    }

    const json = (await res.json()) as DjenResponse;
    if (!Array.isArray(json?.items) || /erro|fail/i.test(json.status ?? ""))
      throw new Error("Resposta inválida do DJEN.");
    const items = json.items;
    const publications: NormalizedPublication[] = items.map((row) => ({
      source: "djen",
      external_id: row.id != null ? String(row.id) : null,
      tribunal: row.siglaTribunal ?? null,
      orgao: row.nomeOrgao ?? null,
      publication_date: row.data_disponibilizacao ?? null,
      cnj: exactCnj(row.numero_processo ?? null),
      content: (row.texto ?? "")
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
      url_original:
        row.link && /^https:\/\/[a-z0-9.-]+\.jus\.br\//i.test(row.link) ? row.link : null,
    }));

    return {
      ok: true,
      httpStatus: res.status,
      latencyMs: latency,
      publications: publications.filter((p) => p.content.length > 0),
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
      publications: [],
    };
  }
}
