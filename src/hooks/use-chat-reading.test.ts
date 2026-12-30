import { describe, expect, it } from "vitest";
import { readingBars } from "./use-chat-reading";

describe("Barras da conversa no celular", () => {
  it("não oculta o botão do teclado ao abrir uma resposta ou oscilar alguns pixels", () => {
    expect(readingBars(175, 175, 1100)).toBeNull();
    expect(readingBars(175, 180, 1100)).toBeNull();
    expect(readingBars(175, 162, 1100)).toBeNull();
    expect(readingBars(0, 45, 1100)?.view).toBe("read");
  });

  it("recolhe as barras ao avançar e as recupera ao voltar", () => {
    expect(readingBars(85, 150, 1100)?.view).toBe("quiet");
    expect(readingBars(150, 115, 1100)?.view).toBe("read");
  });

  it("mantém os controles acessíveis nas extremidades, inclusive com rebote", () => {
    expect(readingBars(90, -30, 1100)).toEqual({ y: 0, view: "read" });
    expect(readingBars(800, 1101, 1100)).toEqual({ y: 1100, view: "read" });
    expect(readingBars(0, 0, 0)?.view).toBe("read");
  });
});
