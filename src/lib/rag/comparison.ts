import { rankLexical, termsForSearch } from "./lexical";
import type { Candidate } from "./retrieval";

const generic = new Set([
  "pedido",
  "pedidos",
  "posição",
  "tese",
  "argumento",
  "argumentos",
  "alegação",
  "alegações",
  "petição",
  "inicial",
  "defesa",
  "contestação",
  "impugnação",
]);

// Em um confronto, contar todas as palavras juntas tende a privilegiar quem
// resume o caso. Buscar cada objeto separadamente sem pressupor quem tem razão.
export function comparisonSubjects(question: string): string[][] {
  const m = question.match(
    /\b(?:compare|comparar|confronte|confrontar|contraste|coteje|cotejar|comparação entre|confronto entre)\s+([^.!?;]{3,240}?)\s+(com|versus|vs\.?|e)\s+([^.!?;]{3,240})/iu,
  );
  if (!m) return [];
  const sides = [m[1], m[3]].map((part) => {
    const terms = termsForSearch(part);
    const focus = terms.filter((t) => !generic.has(t));
    return focus.length >= 2 ? focus : terms;
  });
  return sides.every((s) => s.length >= 2) ? sides : [];
}

const words = (s: string) =>
  s
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

// Reservar uma evidência por objeto apenas quando houver correspondência real.
// Usar o teor literal da peça, sem atribuir autoria pela ordem das páginas.
export function comparisonEvidence(
  subjects: string[][],
  rows: Candidate[],
  question = "",
): Candidate[] {
  const wantsRelief = /\b(?:inicial|pedidos?|pleitos?)\b/iu.test(question);
  const selected: Candidate[] = [];
  for (const terms of subjects) {
    const keys = terms.map((t) => words(t).join(""));
    const matches = rankLexical(terms, rows)
      .flatMap((row) => {
        if (selected.some((s) => s.id === row.id)) return [];
        const tokens = words(row.content);
        const seen = new Set(tokens);
        const count = keys.filter((k) => seen.has(k)).length;
        if (count < 2) return [];
        const pairs = new Set(tokens.slice(1).map((token, i) => tokens[i] + " " + token));
        const phrases = keys.slice(1).filter((token, i) => pairs.has(keys[i] + " " + token)).length;
        // Entre reproduções literais, dar preferência à formulação dos pedidos.
        // Esse sinal só ordena resultados. O texto da peça fundamenta a atribuição.
        const direct = wantsRelief
          ? Math.min(
              3,
              tokens
                .join(" ")
                .match(
                  /\b(?:condenar (?:a|o)|seja condenad[ao]|procedencia|julgar procedente|requer se|requer a|requer o)\b/g,
                )?.length ?? 0,
            )
          : 0;
        const relevance = row.fts_rank + 3 * phrases + direct * 0.5;
        return [{ row, relevance }];
      })
      .sort((a, b) => b.relevance - a.relevance);
    if (matches.length) selected.push(matches[0].row);
  }
  return selected;
}
