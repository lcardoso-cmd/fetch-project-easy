import { expect, it } from "vitest";
import { comparisonSubjects, comparisonEvidence } from "./comparison";
import type { Candidate } from "./retrieval";
const row = (id: string, content: string): Candidate => ({
  id,
  content,
  document_id: "same-volume",
  source_kind: "text",
  vector_similarity: null,
  fts_rank: null,
});
it("reserva espaço para a fonte de cada posição no mesmo volume", () => {
  const sides = comparisonSubjects(
    "Compare o pedido de aluguel futuro da Alfa na inicial com a posição da Beta sobre entrega dos bens. Indique as fontes.",
  );
  expect(sides).toEqual([
    ["aluguel", "futuro", "alfa"],
    ["beta", "entrega", "bens"],
  ]);
  const rows = [
    row(
      "replica",
      "Beta discute o aluguel do imóvel e o futuro da obra da Alfa e entrega dos bens.",
    ),
    row("inicial", "Alfa requer aluguel futuro até a restituição ou indenização."),
    row("defesa", "Beta: entrega dos bens foi em março."),
  ];
  expect(comparisonEvidence(sides, rows)[0].id).toBe("inicial");
  expect(comparisonEvidence(sides, rows)[1].content).toContain("entrega dos bens");
});
it("não preenche lacunas com trecho sem relação ou com duplicata", () => {
  const s = comparisonSubjects("Confronte a quantidade contratada com a medição final.");
  expect(
    comparisonEvidence(s, [row("a", "Atesto medição final"), row("b", "Ajuste de quantidade")]).map(
      (x) => x.id,
    ),
  ).toEqual(["a"]);
  expect(comparisonSubjects("Que diligência foi determinada?")).toEqual([]);
  expect(comparisonSubjects("Compare A com B")).toEqual([]);
});

it("prioriza a formulação do pedido diante de resumos do mesmo objeto", () => {
  const q =
    "Compare o pedido de ressarcimento integral na inicial com a defesa sobre entrega parcial.";
  const rows = [
    row("resumo", "A autora falou em ressarcimento integral na inicial."),
    row("origem", "Pela procedência, para condenar a requerida ao ressarcimento integral."),
    row("resposta", "A requerida alega entrega parcial."),
  ];
  expect(comparisonEvidence(comparisonSubjects(q), rows, q).map((r) => r.id)).toEqual([
    "origem",
    "resposta",
  ]);
});
