import { expect, it } from "vitest";
import { pageRequests, pickRequested } from "./page-request";
const fl = (number: number) => ({ kind: "folio" as const, number });
it("separa carimbo, página física e data", () => {
  expect(pageRequests("Fls. 4.067 e 4077, 4.092, página 169 do PDF em 18/4/2026")).toEqual([
    fl(4067),
    fl(4077),
    fl(4092),
    { kind: "page", number: 169 },
  ]);
  expect(pageRequests("Folhas 11 a 13, fl. 12")).toEqual([fl(11), fl(12), fl(13)]);
  expect(pageRequests("item 2018, pedido em 02/2026, fl. 01/03/2020")).toEqual([]);
  expect(() => pageRequests("fls. 1–999999")).toThrow(/12 folhas/);
});
it("preserva duas folhas de mesmo carimbo e recusa folha sem verificação", () => {
  const a = {
    document_id: "d",
    source_kind: "pdf",
    content: "trecho",
    fts_rank: null,
    vector_similarity: null,
    metadata: { folio: 3, folio_verified: true },
  };
  const { exact, missing } = pickRequested(
    [fl(3), fl(2), fl(4)],
    [
      { ...a, id: "a", page_start: 2 },
      { ...a, id: "b", page_start: 3 },
      { ...a, id: "c", page_start: 4, metadata: { folio: 4, folio_verified: false } },
    ],
  );
  expect(exact.map((r) => r.id)).toEqual(["a", "b"]);
  expect(missing).toEqual([fl(2), fl(4)]);
});
