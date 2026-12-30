import { expect, it } from "vitest";
import { structuredChunk } from "./chunking";
import { pageWithinFile, storeCitation, verifiedFolio } from "./provenance";
import { documentQuery, termsForSearch } from "./lexical";

it("não mistura folhas nem transfere frases da página anterior", () => {
  const a = "Conteúdo da página anterior. ".repeat(24);
  const b = "Conteúdo da segunda folha.";
  const chunks = structuredChunk(
    [a, b, b].map((content, i) => ({ content, page: i + 1, kind: "text" })),
  );
  expect(chunks.map((x) => [x.page_start, x.page_end])).toEqual([
    [1, 1],
    [2, 2],
    [3, 3],
  ]);
  expect(chunks[1]!.content).toBe(b);
  expect(chunks[2]!.content).toBe(b);
});
it("preserva a folha dos autos e o endereço local ao reabrir a conversa", () => {
  const source = storeCitation({
    ref: "F2",
    chunk_id: "abc",
    document_id: "def",
    filename: "parte.pdf",
    group_key: "g",
    base_filename: "autos.pdf",
    part_index: 4,
    part_count: 4,
    page: 397,
    page_in_part: pageWithinFile(397, 300, 97),
    folio: verifiedFolio({ folio_verified: true, folio: 397 }),
    location: "fl. 397 dos autos",
    source_kind: "text",
    snippet: "Trecho",
    score: 0,
    vector_similarity: null,
    fts_rank: null,
    is_context: false,
  });
  expect(JSON.parse(JSON.stringify(source))).toMatchObject({
    part_index: 4,
    folio: 397,
    page: 397,
    page_in_part: 97,
    group_key: "g",
  });
  expect(verifiedFolio({ folio: 123 })).toBeNull();
  expect(pageWithinFile(100, 100, 50)).toBeNull();
  expect(pageWithinFile(151, 100, 50)).toBeNull();
});
it("não incorpora operadores recebidos na pergunta à consulta textual", () => {
  expect(documentQuery(termsForSearch("Qual o valor da causa?"))).toBe("(valor & causa)");
  expect(termsForSearch("texto | !excluir : & 'palavra'")).toEqual(["texto", "excluir", "palavra"]);
});
