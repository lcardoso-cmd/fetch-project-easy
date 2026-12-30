import { verifiedFolio } from "./provenance";
import type { Candidate } from "./retrieval";

export type PageRequest = { kind: "folio" | "page"; number: number };

// A numeração impressa pelo tribunal nem sempre coincide com a posição no PDF.
export function pageRequests(text: string): PageRequest[] {
  const refs: PageRequest[] = [];
  const number = "(?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,7})(?!\\d|[./]\\d)";
  const pattern = new RegExp(
    "\\b(fls?|folhas?|p[áa]g(?:inas?)?s?|p)\\.?\\s*(?:n[º°.]?\\s*)?(" + number + ")",
    "giu",
  );
  const more = new RegExp("^\\s*(,|e\\b|à|a\\b|até\\b|[-–—])\\s*(" + number + ")", "iu");
  for (const match of text.matchAll(pattern)) {
    const kind = /^f/i.test(match[1]) ? "folio" : "page";
    const add = (n: number) => {
      if (n && !refs.some((r) => r.kind === kind && r.number === n)) refs.push({ kind, number: n });
      if (refs.length > 12) throw new Error("Consulte até 12 folhas específicas por pergunta.");
    };
    let prev = Number(match[2].replaceAll(".", ""));
    add(prev);
    let tail = text.slice(match.index! + match[0].length);
    for (let m = more.exec(tail); m; m = more.exec(tail)) {
      const next = Number(m[2].replaceAll(".", ""));
      if (!/^(,|e)$/i.test(m[1]) && next > prev) {
        for (let n = prev + 1; n < next; n++) add(n);
      }
      add(next);
      prev = next;
      tail = tail.slice(m[0].length);
    }
  }
  return refs;
}

type Row = Candidate & { metadata?: unknown };
export function pickRequested(refs: PageRequest[], rows: Row[]) {
  const matched = refs.map((ref) =>
    rows.filter((r) =>
      ref.kind === "folio" ? verifiedFolio(r.metadata) === ref.number : r.page_start === ref.number,
    ),
  );
  const missing = refs.filter((_, i) => !matched[i].length);
  const found = new Map<string, Candidate>();
  // A primeira passagem reserva uma evidência por referência, inclusive em autos extensos.
  for (let i = 0; i < Math.max(0, ...matched.map((group) => group.length)); i++) {
    for (const group of matched) {
      const row = group[i];
      if (row && found.size < 16) found.set(row.id, row);
    }
  }
  return {
    exact: [...found.values()],
    missing,
    truncated: matched.some((group) => group.some((row) => !found.has(row.id))),
  };
}
