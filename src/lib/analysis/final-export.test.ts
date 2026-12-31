import { beforeEach, describe, expect, it, vi } from "vitest";
import { blank, draft, evolve, type Doc, type Source } from "./core";
import { verifyFinalBoard } from "./service.server";
const mocked = vi.hoisted(() => ({ latest: vi.fn() }));
vi.mock("./vault.server", () => ({
  latest: mocked.latest,
  base: () => "fixture-only",
  commitBook: vi.fn(),
}));
const doc: Doc = {
  id: crypto.randomUUID(),
  name: "Autos teste.pdf",
  hash: "sample",
  status: "ready",
  created: "",
  pages: 3,
  offset: 0,
  count: 1,
  version: "2026-01-01_1",
};
const ref: Source = {
  id: crypto.randomUUID(),
  document: doc.id,
  name: doc.name,
  page: 2,
  local: 2,
  folio: 12,
  place: "",
  text: "O valor documentado é R$ 100,00.",
};
const owner = crypto.randomUUID(),
  peer = crypto.randomUUID();
let book = evolve(
  blank(),
  { type: "ack", id: doc.id, version: doc.version, affected: [], note: "Triagem concluída" },
  owner,
  [doc],
  [],
);
const item = {
  ...draft("Fato"),
  title: "Valor",
  finding: "Sustentado" as const,
  conclusion: "Prova localizada",
  refs: [ref.id],
};
book = evolve(book, { type: "save", item }, owner, [doc], [ref]);
book = evolve(
  book,
  { type: "review", id: item.id, decision: "Aprovado", note: "Conferido de forma independente" },
  peer,
  [doc],
  [ref],
);
const originalRow = {
  id: ref.id,
  document_id: doc.id,
  page_start: 2,
  page_end: 2,
  metadata: { folio: 12, folio_verified: true },
  content: ref.text,
  chunk_index: 0,
  sheet_name: null,
  row_start: null,
  row_end: null,
};
function fixture(row: typeof originalRow | null = originalRow, changeInventory = false) {
  let inventories = 0;
  const c = {
    organizationId: "org",
    userId: "user",
    supabase: {
      rpc: async () => ({ data: true, error: null }),
      from: (table: string) => {
        const q: Record<string, unknown> = {};
        for (const key of ["select", "eq", "order", "in"]) q[key] = () => q;
        q.maybeSingle = async () => ({ data: { id: "case" }, error: null });
        q.range = async () => ({
          data: [
            {
              id: doc.id,
              filename: doc.name,
              page_count: 3,
              page_offset: 0,
              content_hash: "sample",
              processing_status: "ready",
              document_chunks: [{ count: 1 }],
              updated_at: changeInventory && ++inventories > 1 ? "2026-01-02" : "2026-01-01",
              created_at: "2026-01-01",
            },
          ],
          error: null,
        });
        q.then = (f: (r: unknown) => unknown) =>
          Promise.resolve({
            data: table === "document_chunks" && row ? [row] : [],
            error: null,
          }).then(f);
        return q;
      },
    },
  } as unknown as Parameters<typeof verifyFinalBoard>[0];
  return c;
}
beforeEach(() => mocked.latest.mockReset().mockResolvedValue(book));
describe("Liberação do relatório conferido", () => {
  it("revalida no banco a revisão e as fontes antes de emitir", async () => {
    const result = await verifyFinalBoard(fixture(), "case", book.revision);
    expect(result.book.revision).toBe(book.revision);
    expect(mocked.latest).toHaveBeenCalledTimes(2);
  });
  it("bloqueia versão obsoleta antes de ler conteúdo", async () => {
    await expect(verifyFinalBoard(fixture(), "case", book.revision - 1)).rejects.toThrow(/mudou/);
  });
  it("bloqueia fonte removida ou folha alterada mesmo com contagem e revisão iguais", async () => {
    await expect(verifyFinalBoard(fixture(null), "case", book.revision)).rejects.toThrow(/fonte/);
    await expect(
      verifyFinalBoard(
        fixture({ ...originalRow, metadata: { folio: 99, folio_verified: true } }),
        "case",
        book.revision,
      ),
    ).rejects.toThrow(/fonte/);
  });
  it("bloqueia o arquivo se outro usuário atualizar a versão do documento durante a emissão", async () => {
    await expect(
      verifyFinalBoard(fixture(originalRow, true), "case", book.revision),
    ).rejects.toThrow(/mudou/);
  });
  it("não gera relatório conferido com fonte interna ou vínculo sem trecho", async () => {
    mocked.latest.mockResolvedValueOnce({ ...book, internal: [doc.id] });
    await expect(verifyFinalBoard(fixture(), "case", book.revision)).rejects.toThrow(/pendências/);
    mocked.latest.mockResolvedValueOnce({
      ...book,
      items: book.items.map((i) => ({ ...i, sources: [] })),
    });
    await expect(verifyFinalBoard(fixture(), "case", book.revision)).rejects.toThrow(/pendências/);
  });
  it("não libera se outro usuário salvar enquanto as fontes estão sendo verificadas", async () => {
    mocked.latest
      .mockResolvedValueOnce(book)
      .mockResolvedValueOnce({ ...book, revision: book.revision + 1 });
    await expect(verifyFinalBoard(fixture(), "case", book.revision)).rejects.toThrow(/mudou/);
  });
});
