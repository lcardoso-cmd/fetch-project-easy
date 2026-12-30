import type { Candidate } from "./retrieval";

// Em perguntas completas o plainto_tsquery exige até os verbos interrogativos.
// Buscar também pares de termos no mesmo trecho, preservando acentos no Postgres.
const common = new Set(
  "qual quais quando como onde porque que quem quantos quantas deve devem uma uns das dos pelo pela para por aos nos nas sobre com sem entre existe são foi foram está estão sua seu seus suas cite indique informe explique identifique mostre responda página páginas folha folhas autos fontes fonte processo documento documentos trecho trechos referência referências".split(
    " ",
  ),
);

export function termsForSearch(question: string) {
  const terms = question.toLocaleLowerCase("pt-BR").match(/[\p{L}\p{N}]{3,40}/gu) ?? [];
  return [...new Set(terms.filter((t) => !common.has(t)))].slice(0, 14);
}

export function documentQuery(terms: string[]) {
  if (terms.length < 2) return terms[0] ?? "";
  // Os termos são puramente alfanuméricos. Não interpolar a pergunta bruta.
  return terms
    .slice(1)
    .map((term, i) => `(${terms[i]} & ${term})`)
    .join(" | ");
}

const normalized = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export function rankLexical(terms: string[], rows: Candidate[]) {
  const keys = terms.map(normalized);
  const entries = rows.map((row) => {
    const words = normalized(row.content).match(/[\p{L}\p{N}]+/gu) ?? [];
    const hits = new Set(words);
    return { row, found: keys.map((k) => hits.has(k)) };
  });
  const weights = keys.map(
    (_, i) => 1 + Math.log((entries.length + 1) / (1 + entries.filter((e) => e.found[i]).length)),
  );
  return entries
    .map(({ row, found }) => ({
      ...row,
      fts_rank: found.reduce(
        (sum, hit, i) => sum + (hit ? weights[i]! + (found[i - 1] ? 0.8 : 0) : 0),
        0,
      ),
    }))
    .sort((a, b) => b.fts_rank - a.fts_rank);
}

export function cosine(a: number[], b: number[]): number | null {
  if (a.length !== b.length || !a.length) return null;
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! ** 2;
    nb += b[i]! ** 2;
  }
  const score = dot / Math.sqrt(na * nb);
  return Number.isFinite(score) ? score : null;
}
