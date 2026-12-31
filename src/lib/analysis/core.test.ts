import { expect, it, describe } from "vitest";
import {
  blank,
  parseMoney,
  checks,
  draft,
  evolve,
  validate,
  matchImpact,
  literalEvidenceChecks,
  exposure,
  duplicate,
  balance,
  ranges,
  changed,
  words,
  type Source,
  type Doc,
  type Entry,
  type Book,
} from "./core";
import { workbook, issues } from "./deliverables";
const id = () => crypto.randomUUID(),
  owner = id(),
  peer = id();
const doc: Doc = {
  id: id(),
  name: "Medição.pdf",
  hash: "abc",
  created: "",
  offset: 0,
  count: 2,
  pages: 5,
  status: "ready",
  version: "v1",
};
const ref: Source = {
  id: id(),
  name: doc.name,
  page: 2,
  local: 2,
  document: doc.id,
  folio: null,
  place: "",
  text: "Medição adicional de julho",
};
const claim: Entry = {
  ...draft(),
  title: "Medição adicional",
  finding: "Sustentado",
  refs: [ref.id],
  supported: 10000,
  requested: 13000,
  conclusion: "Conferido",
  payments: [
    { amount: 6000, ref: "OP-1", source: ref.id },
    { amount: 2500, ref: "OP-2", source: ref.id },
  ],
};
const save = (b: Book, i = claim) => evolve(b, { type: "save", item: i }, owner, [doc], [ref]);
const review = (b: Book, by = peer, k = claim.id) =>
  evolve(b, { type: "review", id: k, decision: "Aprovado", note: "Revisto" }, by, [doc], [ref]);
const triage = (b: Book) =>
  evolve(
    b,
    { type: "ack", affected: [], version: doc.version, id: doc.id, note: "Revisado" },
    owner,
    [doc],
    [],
  );
describe("Análise do processo", () => {
  it("conserva centavos e campo desconhecido", () => {
    expect(parseMoney("R$ 10.059,02")).toBe(1005902);
    expect(parseMoney("0,4")).toBe(40);
    expect(parseMoney("")).toBeNull();
    expect(() => parseMoney("10.95")).toThrow();
    expect(() => parseMoney("=1+1")).toThrow();
  });
  it("não deduz novamente uma baixa já vinculada", () => {
    expect(balance(claim)).toBe(1500);
    expect(() =>
      validate({ ...claim, id: id(), payments: [{ amount: 1, ref: "op 1", source: ref.id }] }, [
        claim,
      ]),
    ).toThrow(/duplicada/);
  });
  it("impede baixa acima da base", () =>
    expect(() => save(blank(), { ...claim, supported: 0 })).toThrow(/baixas/));
  it("separa alternativas e não confunde falta de dados com zero", () => {
    expect(exposure([claim, { ...claim, alternative: "outro" }, draft()])).toMatchObject({
      unknown: 1,
      requested: 13000,
      net: 1500,
      excluded: 1,
    });
    expect(exposure([draft()]).net).toBeNull();
  });
  it("não aceita fonte de outro processo ou interna", () => {
    expect(() => evolve(blank(), { type: "save", item: claim }, owner, [], [ref])).toThrow();
    expect(() => save({ ...blank(), internal: [doc.id] })).toThrow();
  });
  it("bloqueia autoaprovação e mantém versões", () => {
    const b = save(blank());
    expect(() => review(b, owner)).toThrow();
    const v2 = review(b);
    expect(b.items[0].review).toBeUndefined();
    expect(v2.revision).toBe(2);
    expect(v2.items[0].review?.by).toBe(peer);
  });
  it("nova triagem reabre dependências e conserva a versão anterior", () => {
    const linked = {
      ...draft("Audiência"),
      title: "Depoimento",
      finding: "Atendido" as const,
      refs: [ref.id],
      conclusion: "Perguntar",
      links: [claim.id],
    };
    const b = review(save(review(save(blank())), linked), peer, linked.id);
    const next = triage(b);
    expect(next.items.every((t) => !t.review)).toBe(true);
    expect(b.items.every((t) => t.review)).toBe(true);
    expect(changed(next, [doc])).toHaveLength(0);
    expect(changed(next, [{ ...doc, version: "v2" }])).toHaveLength(1);
  });
  it("alteração invalida aprovação dependente", () => {
    const other = {
      ...draft("Fato"),
      title: "Fato B",
      finding: "Atendido" as const,
      refs: [ref.id],
      conclusion: "Conferido",
      links: [claim.id],
    };
    const b = review(save(review(save(blank())), other), peer, other.id);
    expect(save(b).items.every((t) => !t.review)).toBe(true);
    expect(() => save(b, { ...claim, links: [other.id] })).toThrow(/circular/);
  });
  it("detecta duplicatas, remissões e páginas sem narrativa de cobertura integral", () => {
    expect(duplicate(doc, [doc, { ...doc, id: id() }])).toBeTruthy();
    expect(ranges([4, 6, 3, 5, 9, 9])).toBe("3–6, 9");
    expect(checks({ ...draft("Quesito"), opposing: "Vide quesito anterior" }, [])).toContain(
      "Verificar destino da remissão",
    );
  });
  it("destaca correspondências em novo documento", () =>
    expect(matchImpact(save(blank()).items, new Set(words(ref.text)), id())[0].id).toBe(claim.id));
  it("não libera entrega quando falta fonte ou aprovação", () => {
    expect(issues(save(blank()), [doc]).length).toBeGreaterThan(0);
    const b = review(save(triage(blank())));
    expect(issues(b, [doc])).toEqual([]);
    expect(issues(b, []).length).toBeGreaterThan(0);
  });
  it("reabre planilha com fórmulas e fontes", async () => {
    const { X, wb } = await workbook(save(blank()), [doc]);
    const x = X.read(X.write(wb, { type: "array", bookType: "xlsx" }), { type: "array" });
    expect(x.Sheets.Pedidos.F2.f).toMatch(/SUMIF/);
    expect(x.Sheets.Pedidos.G2.f).toBe("ROUND(D2-F2,2)");
    expect(x.Sheets.Pedidos.G2.v).toBe(15);
    expect(x.Sheets.Fontes.D2.v).toBe(doc.name);
    expect(x.Sheets.Fontes.E2.v).toBe(2);
    expect(x.Sheets.Baixas.D3.v).toBe(25);
  });
});

describe("Conferência literal — nunca é aprovação documental", () => {
  it("compara moeda e data somente aos trechos vinculados, mantendo valores derivados para conferência", () => {
    const item = { ...save(blank()).items[0], date: "2026-07-05" };
    const primary = { ...ref, text: "Em 5/7/2026 consta R$ 130,00 e R$ 60,00; documento nº 100." };
    const unrelated = { ...ref, id: id(), text: "R$ 100,00 e R$ 25,00" };
    const checks = literalEvidenceChecks({ ...item, sources: [primary, unrelated] });
    expect(checks.map((c) => [c.label, c.status])).toEqual([
      ["Data", "literal"],
      ["Valor pedido", "literal"],
      ["Base documentada", "review"],
      ["Baixa OP-1", "literal"],
      ["Baixa OP-2", "review"],
    ]);
    expect(checks[1].locations).toContain("Medição.pdf · p. 2");
    expect(checks[2].locations).toEqual([]);
  });
  it("não confunde pagamento com moeda sem vínculo nem com valor negativo", () => {
    const saved = save(blank()).items[0],
      other = { ...ref, id: id(), text: "R$ 60,00" };
    const primary = { ...ref, text: "-R$ 60,00, - R$ 60,00, (R$ 60,00), R$ 25,001; 6000; R$ 130." };
    const checks = literalEvidenceChecks({
      ...saved,
      counter: [other.id],
      sources: [primary, other],
    });
    expect(checks.find((c) => c.label === "Baixa OP-1")?.status).toBe("review");
    expect(checks.find((c) => c.label === "Baixa OP-2")?.status).toBe("review");
    expect(checks.find((c) => c.label === "Valor pedido")?.status).toBe("literal");
  });
});
