import { expect, it } from "vitest";
import { folioStampId, readFolioStamp } from "./pdf-folio";

it("aceita um único carimbo judicial no canto superior direito visível", () => {
  const view = { width: 600, convertToViewportRectangle: (r: number[]) => r };
  const stamp = {
    id: "12R",
    rect: [516, 14, 586, 84],
    hasAppearance: true,
    annotationFlags: 132,
    subtype: "Stamp",
  };
  expect(folioStampId([stamp], view)).toBe("12R");
  expect(folioStampId([stamp, { ...stamp, id: "13R" }], view)).toBeUndefined();
  expect(folioStampId([{ ...stamp, subtype: "Link" }], view)).toBeUndefined();
  expect(folioStampId([{ ...stamp, rect: [10, 14, 80, 84] }], view)).toBeUndefined();
});
it("não confunde o número do corpo da petição com a folha do carimbo", () => {
  const ops = { beginAnnotation: 1, endAnnotation: 2, paintImageXObject: 3, showText: 4 };
  const list = {
    fnArray: [4, 1, 3, 4, 2],
    argsArray: [[[{ unicode: "8" }]], ["12R"], [], [[{ unicode: "3" }, { unicode: "7" }]], []],
  };
  expect(readFolioStamp("12R", list, ops)).toBe(37);
  expect(readFolioStamp("13R", list, ops)).toBeUndefined();
  expect(readFolioStamp("12R", { ...list, fnArray: [4, 1, 0, 4, 2] }, ops)).toBeUndefined();
  expect(readFolioStamp("12R", { ...list, fnArray: [4, 1, 3, 4, 4, 2] }, ops)).toBeUndefined();
  expect(readFolioStamp("12R", { ...list, fnArray: [4, 1, 3, 4] }, ops)).toBeUndefined();
});
