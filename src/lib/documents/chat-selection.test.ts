import { describe, expect, it } from "vitest";
import { addFreshReadySelection, toggleReadySelection, unavailableSelectedIds } from "./chat-selection";

describe("recuperação de seleção de documentos do chat", () => {
  it("preserva a seleção indisponível até remoção explícita após exclusão, sem ampliar o escopo", () => {
    const selected = new Set(["apagado", "mantido"]);
    const catalog = ["mantido", "não-selecionado"];
    expect(unavailableSelectedIds(selected, catalog)).toEqual(["apagado"]);
    expect([...selected]).toEqual(["apagado", "mantido"]);
    const recovered = toggleReadySelection(selected, "apagado", catalog);
    expect([...recovered]).toEqual(["mantido"]);
    expect(unavailableSelectedIds(recovered, catalog)).toEqual([]);
    expect([...toggleReadySelection(recovered, "apagado", catalog)]).toEqual(["mantido"]);
  });

  it("permite remover durante releitura e não o recoloca automaticamente quando pronto", () => {
    const selected = new Set(["releitura"]);
    expect(unavailableSelectedIds(selected, [])).toEqual(["releitura"]);
    const explicitlyEmpty = toggleReadySelection(selected, "releitura", []);
    expect([...explicitlyEmpty]).toEqual([]);
    expect([...addFreshReadySelection(explicitlyEmpty, ["releitura", "novo"], true)]).toEqual([]);
    expect([...toggleReadySelection(explicitlyEmpty, "releitura", ["releitura"])]).toEqual(["releitura"]);
  });

  it("auto-seleciona novos documentos apenas antes de escolha explícita e preserva Nenhum", () => {
    expect([...addFreshReadySelection(new Set(), ["a"], false)]).toEqual(["a"]);
    expect([...addFreshReadySelection(new Set(), ["b"], true)]).toEqual([]);
    expect([...addFreshReadySelection(new Set(["a"]), ["b"], true)]).toEqual(["a"]);
  });
});
