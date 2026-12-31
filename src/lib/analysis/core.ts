import { z } from "zod";
export const types = [
  "Pedido",
  "Fato",
  "Quesito",
  "Audiência",
  "Diligência",
  "Decisão",
  "Contrato",
  "Ordem processual",
] as const;
export const findings = [
  "Em análise",
  "Sustentado",
  "Controvertido",
  "Não localizado",
  "Resposta parcial",
  "Remissão",
  "Método divergente",
  "Atendido",
] as const;
const id = z.string().uuid(),
  note = z.string().trim().max(5000);
const cents = z.number().int().nonnegative().max(9000000000000);
export const line = z.object({
  ref: z.string().trim().min(1).max(120),
  amount: cents.positive(),
  source: id,
});
export const entry = z.object({
  id,
  kind: z.enum(types),
  title: z.string().trim().min(1).max(450),
  date: z
    .string()
    .max(10)
    .refine(
      (d) =>
        !d ||
        (/^\d{4}-\d\d-\d\d$/.test(d) &&
          !isNaN(Date.parse(d)) &&
          new Date(d).toISOString().slice(0, 10) === d),
    ),
  position: note,
  opposing: note,
  conclusion: note,
  person: z.string().max(160),
  finding: z.enum(findings),
  refs: z.array(id).max(24),
  counter: z.array(id).max(24),
  links: z.array(id).max(24),
  requested: cents.nullable(),
  supported: cents.nullable(),
  disputed: cents.nullable(),
  payments: z.array(line).max(80),
  alternative: z
    .string()
    .trim()
    .max(80)
    .refine((s) => s.toLowerCase() !== "incluir"),
  questionId: id.nullable(),
});
export type Entry = z.infer<typeof entry>;
export type Source = {
  id: string;
  document: string;
  name: string;
  page: number | null;
  local: number | null;
  folio: number | null;
  text: string;
  place: string;
};
export type Doc = {
  id: string;
  name: string;
  version: string;
  hash: string | null;
  status: string;
  pages: number | null;
  offset: number;
  created: string;
  count: number;
};
export type RecordItem = Entry & {
  author: string;
  at: string;
  version: number;
  review?: { by: string; at: string; decision: "Aprovado" | "Devolver"; note: string };
  sources: Source[];
};
export type Book = {
  revision: number;
  items: RecordItem[];
  internal: string[];
  seen: Record<string, string>;
  by: string;
  at: string;
  event: string;
};
export const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("save"), item: entry }),
  z.object({
    type: z.literal("review"),
    id,
    decision: z.enum(["Aprovado", "Devolver"]),
    note: note.refine((s) => s.length > 2),
  }),
  z.object({ type: z.literal("exclude"), id, internal: z.boolean() }),
  z.object({
    type: z.literal("ack"),
    id,
    version: z.string().max(160),
    affected: z.array(id).max(300),
    note: note.refine((s) => s.length > 2),
  }),
  z.object({ type: z.literal("remove"), id }),
  z.object({ type: z.literal("restore"), item: entry }),
]);
export type Action = z.infer<typeof action>;
export function blank(): Book {
  return { revision: 0, items: [], seen: {}, internal: [], by: "", at: "", event: "Início" };
}
export function draft(kind: Entry["kind"] = "Pedido"): Entry {
  return {
    id: crypto.randomUUID(),
    kind,
    title: "",
    date: "",
    position: "",
    opposing: "",
    conclusion: "",
    person: "",
    finding: "Em análise",
    refs: [],
    counter: [],
    links: [],
    requested: null,
    supported: null,
    disputed: null,
    payments: [],
    alternative: "",
    questionId: null,
  };
}
export function parseMoney(v: string) {
  const a = v.trim().replace(/^R\$\s*/, "");
  if (!a) return null;
  if (!/^(?:\d{1,11}|\d{1,3}(?:\.\d{3}){1,3})(?:,\d{1,2})?$/.test(a))
    throw Error("Use reais com vírgula nos centavos, por exemplo 1.250,50.");
  const [n, d = ""] = a.replaceAll(".", "").split(",");
  return cents.parse(Number(n) * 100 + Number(d.padEnd(2, "0")));
}
export const brl = (n: number | null) =>
  n === null
    ? "Sem valor"
    : (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function balance(i: Entry) {
  return i.supported === null ? null : i.supported - i.payments.reduce((s, p) => s + p.amount, 0);
}
export function exposure(items: Entry[]) {
  const claims = items.filter((i) => i.kind === "Pedido"),
    included = claims.filter((i) => !i.alternative);
  const sum = (field: (i: Entry) => number | null) => {
    const values = included.map(field).filter((v): v is number => v !== null);
    return values.length ? values.reduce((s, v) => s + v, 0) : null;
  };
  return {
    requested: sum((i) => i.requested),
    supported: sum((i) => i.supported),
    disputed: sum((i) => i.disputed),
    net: sum(balance),
    unknown: included.filter((i) => i.supported === null).length,
    excluded: claims.length - included.length,
  };
}
export function location(s: Source) {
  return [s.name, s.page ? "p. " + s.page : null, s.folio ? "fl. " + s.folio : null, s.place]
    .filter(Boolean)
    .join(" · ");
}
/** Conferência literal conservadora: não testa nexo, sujeito, período ou
 * admissibilidade. Um valor calculado pode não aparecer literalmente no trecho.
 * A ausência é sinal de revisão, nunca prova de inexistência ou divergência.
 */
export function literalEvidenceChecks(i: RecordItem) {
  const linked = new Set([...i.refs, ...i.counter]);
  const sources = i.sources.filter((s) => linked.has(s.id));
  const search = (
    label: string,
    value: string,
    eligible: Source[],
    hasLiteral: (text: string) => boolean,
  ) => {
    const matches = eligible.filter((s) => hasLiteral(s.text));
    return {
      label,
      value,
      status: (matches.length ? "literal" : "review") as "literal" | "review",
      locations: [...new Set(matches.map(location))],
    };
  };
  const moneyIn = (value: number) => (text: string) => {
    // Exigir R$ evita tomar número de processo, folha ou quantidade por dinheiro.
    const values = text.matchAll(/R\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)(?!\d|[.,]\d)/gi);
    for (const match of values) {
      // Não confundir uma indicação negativa ou débito entre parênteses com valor positivo.
      const before = text.slice(0, match.index).trimEnd();
      if (/[-−(]$/.test(before)) continue;
      try {
        if (parseMoney(match[1]) === value) return true;
      } catch {
        /* formato ambíguo: não confirmar */
      }
    }
    return false;
  };
  const dateIn = (iso: string) => (text: string) => {
    const [year, month, day] = iso.split("-");
    const candidates =
      text.match(/(?<!\d)(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})(?!\d)/g) ?? [];
    return candidates.some((candidate) => {
      if (candidate === iso) return true;
      const parts = candidate.split("/");
      return (
        parts.length === 3 &&
        parts[2] === year &&
        Number(parts[1]) === Number(month) &&
        Number(parts[0]) === Number(day)
      );
    });
  };
  const checks = [];
  if (i.date)
    checks.push(search("Data", i.date.split("-").reverse().join("/"), sources, dateIn(i.date)));
  if (i.kind === "Pedido") {
    for (const [label, value] of [
      ["Valor pedido", i.requested],
      ["Base documentada", i.supported],
      ["Valor controvertido", i.disputed],
    ] as const)
      if (value !== null) checks.push(search(label, brl(value), sources, moneyIn(value)));
    for (const p of i.payments)
      checks.push(
        search(
          "Baixa " + p.ref,
          brl(p.amount),
          sources.filter((s) => s.id === p.source),
          moneyIn(p.amount),
        ),
      );
  }
  return checks;
}
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function checks(i: Entry, all: Entry[]) {
  const errors: string[] = [];
  if (!i.refs.length && !i.counter.length) errors.push("Sem trecho de origem");
  if (i.finding === "Em análise") errors.push("Resultado em aberto");
  if (!i.conclusion) errors.push("Conclusão pendente");
  if (i.refs.some((r) => i.counter.includes(r))) errors.push("Mesmo trecho nas duas posições");
  if (i.kind === "Quesito" && !i.opposing) errors.push("Resposta não transcrita");
  if (i.kind === "Quesito" && /conforme|vide |remet|report[ao]|quesito anterior/i.test(i.opposing))
    errors.push("Verificar destino da remissão");
  if (
    i.kind === "Quesito" &&
    /prejudicad|não se aplica|sem elementos|não compete/i.test(i.opposing)
  )
    errors.push("Conferir suficiência da resposta");
  if (i.kind === "Pedido" && i.supported === null) errors.push("Base ainda não quantificada");
  if (i.requested !== null && i.supported !== null && i.supported > i.requested)
    errors.push("Base superior ao pedido");
  if (i.links.some((id) => !all.some((x) => x.id === id))) errors.push("Vínculo removido");
  return errors;
}
export function validate(i: Entry, items: Entry[]) {
  const others = items.filter((t) => t.id !== i.id);
  if (i.links.some((k) => !others.some((t) => t.id === k)))
    throw Error("Confira os vínculos com outros itens.");
  if (i.questionId && others.some((t) => t.questionId === i.questionId))
    throw Error("Quesito já cadastrado na análise.");
  if (
    i.kind !== "Pedido" &&
    (i.payments.length || i.requested !== null || i.supported !== null || i.disputed !== null)
  )
    throw Error("Valores devem ser vinculados a um pedido.");
  if (related(others, [i.id]).size > 1 && i.links.some((k) => related(others, [i.id]).has(k)))
    throw Error("Vínculo circular. Confira a dependência entre os itens.");
  const paid = new Set(others.flatMap((t) => t.payments.map((p) => norm(p.ref))));
  for (const p of i.payments) {
    if (!norm(p.ref) || paid.has(norm(p.ref)))
      throw Error(
        "Referência de baixa vazia ou duplicada. Identifique cada parcela de forma única.",
      );
    if (!i.refs.includes(p.source)) throw Error("Vincule cada baixa à sua fonte.");
    paid.add(norm(p.ref));
  }
  if (i.payments.length && (i.supported === null || balance(i)! < 0))
    throw Error("Confira a base e as baixas antes de consolidar.");
  if (new Set([...i.refs, ...i.counter]).size !== i.refs.length + i.counter.length)
    throw Error("Trecho repetido.");
}
export function changed(b: Book, docs: Doc[]) {
  return docs.filter((d) => !b.internal.includes(d.id) && b.seen[d.id] !== d.version);
}
export function duplicate(d: Doc, docs: Doc[]) {
  return d.hash ? docs.find((x) => x.id !== d.id && x.hash === d.hash) : undefined;
}
export function related(items: Entry[], ids: string[]) {
  const out = new Set(ids);
  for (let n = 0; n < items.length; n++) {
    const old = out.size;
    for (const i of items) if (i.links.some((k) => out.has(k))) out.add(i.id);
    if (old === out.size) break;
  }
  return out;
}
export function evolve(
  b: Book,
  a: Action,
  user: string,
  docs: Doc[],
  sources: Source[],
  now = new Date().toISOString(),
): Book {
  const next: Book = {
    ...b,
    revision: b.revision + 1,
    at: now,
    by: user,
    items: [...b.items],
    seen: { ...b.seen },
  };
  const mark = (ids: string[]) => {
    const set = related(next.items, ids);
    next.items = next.items.map((t) => (set.has(t.id) ? { ...t, review: undefined } : t));
  };
  if (a.type === "save" || a.type === "restore") {
    const i = entry.parse(a.item);
    validate(i, b.items);
    const ids = [...i.refs, ...i.counter];
    if (
      ids.some(
        (k) =>
          !sources.some(
            (s) =>
              s.id === k &&
              !b.internal.includes(s.document) &&
              docs.some((d) => d.id === s.document),
          ),
      )
    )
      throw Error("Há fontes indisponíveis. Atualize os vínculos.");
    next.items = b.items.filter((t) => t.id !== i.id);
    if (next.items.length >= 300) throw Error("Limite de 300 itens por quadro.");
    next.items.unshift({
      ...i,
      sources: sources.filter((s) => ids.includes(s.id)),
      author: user,
      version: next.revision,
      at: now,
    });
    mark([i.id]);
    next.event = (a.type === "restore" ? "Retomado · " : "Editado · ") + i.title;
  } else if (a.type === "review" || a.type === "remove") {
    const item = b.items.find((t) => t.id === a.id);
    if (!item) throw Error("Item indisponível.");
    if (a.type === "remove") {
      if (b.items.some((x) => x.links.includes(item.id)))
        throw Error("Retire primeiro os vínculos com este item.");
      next.items = b.items.filter((t) => t.id !== item.id);
      next.event = "Retirado · " + item.title;
    } else {
      if (item.author === user) throw Error("A segunda leitura exige outro usuário.");
      if (
        a.decision === "Aprovado" &&
        (item.finding === "Em análise" ||
          !item.conclusion ||
          !item.sources.length ||
          item.sources.some(
            (s) => !docs.some((d) => d.id === s.document) || b.internal.includes(s.document),
          ) ||
          item.links.some((k) => b.items.find((t) => t.id === k)?.review?.decision !== "Aprovado"))
      )
        throw Error("Conclua a análise e confira fontes e aprovação dos itens vinculados.");
      if (a.decision === "Devolver") mark([item.id]);
      next.items = next.items.map((t) =>
        t.id === a.id
          ? { ...t, review: { by: user, at: now, decision: a.decision, note: a.note } }
          : t,
      );
      next.event = a.decision + " · " + item.title;
    }
  } else {
    const d = docs.find((t) => t.id === a.id);
    if (!d) throw Error("Arquivo indisponível.");
    const direct = b.items
      .filter((t) => t.sources.some((s) => s.document === d.id))
      .map((t) => t.id);
    if (a.type === "exclude") {
      if (a.internal && direct.length)
        throw Error("Retire os vínculos com essa fonte antes de classificá-la como interna.");
      next.internal = a.internal
        ? [...new Set([...b.internal, d.id])]
        : b.internal.filter((k) => k !== d.id);
      delete next.seen[d.id];
      next.event = (a.internal ? "Excluído da análise · " : "Reintegrado · ") + d.name;
    } else {
      if (
        d.version !== a.version ||
        b.internal.includes(d.id) ||
        !d.count ||
        !(d.status === "ready" || d.status.startsWith("partial"))
      )
        throw Error("Leitura alterada ou indisponível. Atualize a análise.");
      next.seen[d.id] = d.version;
      mark([...a.affected, ...direct]);
      next.event =
        "Triagem · " +
        d.name +
        " · " +
        a.note +
        " · " +
        [...new Set([...direct, ...a.affected])]
          .map((k) => b.items.find((t) => t.id === k)?.title)
          .filter(Boolean)
          .join(", ");
    }
  }
  return next;
}
export function ranges(pages: number[]) {
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b),
    r: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (sorted[i + 1] === sorted[i] + 1) i++;
    r.push(start === sorted[i] ? String(start) : start + "–" + sorted[i]);
  }
  return r.join(", ");
}
export function words(s: string) {
  return [
    ...new Set(
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z]{5,}|\d{3,}/g) ?? [],
    ),
  ].filter(
    (t) =>
      ![
        "valor",
        "parte",
        "sobre",
        "entre",
        "pelos",
        "documento",
        "pedido",
        "autor",
        "processo",
        "quesito",
        "resposta",
        "laudo",
        "conforme",
        "foram",
        "pelas",
        "reais",
        "dever",
        "juizo",
        "deste",
        "desta",
      ].includes(t),
  );
}
export function matchImpact(items: RecordItem[], index: Set<string>, doc: string) {
  return items
    .map((i) => {
      const terms = words(
        [i.title, i.position, i.person, i.conclusion, ...i.payments.map((p) => p.ref)].join(" "),
      ).filter((t) => index.has(t));
      const linked = i.sources.some((s) => s.document === doc);
      return { id: i.id, terms: terms.slice(0, 6), linked };
    })
    .filter((r) => r.linked || r.terms.length >= 2);
}
