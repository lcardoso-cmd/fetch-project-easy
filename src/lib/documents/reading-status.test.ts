import { expect, it } from "vitest";
import {
  activityTitle,
  partialReadingStatus,
  pendingImages,
  readingSummary,
} from "./reading-status";

it("reconhece os dois formatos antigos de leitura parcial e o atual", () => {
  const prefix = "partial: 5 página(s) lidas como texto · 195 página(s) ";
  expect(pendingImages(prefix + "são imagem e podem ser lidas sob pedido.")).toBe(195);
  expect(pendingImages(prefix + "sem texto suficiente na extração.")).toBe(195);
  for (const n of [1, 195, 200]) expect(pendingImages(partialReadingStatus(200, n))).toBe(n);
  expect(pendingImages("partial: 4 página(s) de imagem sem OCR (arquivo grande).")).toBe(0);
  expect(pendingImages("partial: OCR falhou nas páginas 13, 19")).toBe(0);
});
it("não soma parciais como leituras completas", () => {
  const docs = ["ready", "partial: 5", "partial: 3", "queued", "error", null];
  expect(readingSummary(docs.map((processing_status) => ({ processing_status })))).toEqual({
    complete: 1,
    partial: 2,
  });
});
it("só indica leitura em curso com atividade real", () => {
  expect(activityTitle({ status: "running", stalled: false })).toBe("Em leitura agora");
  expect(activityTitle({ status: "running", stalled: true })).toBe("Leitura interrompida");
  expect(activityTitle({ status: "queued", stalled: false })).toBe("Aguardando na fila");
});
