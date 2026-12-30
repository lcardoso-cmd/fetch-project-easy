/** A numeração judicial pode estar desenhada em uma anotação /Stamp.
 * Só reconhecer o padrão observado no TJRJ, sem inferir por deslocamento.
 * A autenticação do documento não faz parte da leitura do número impresso.
 */
export interface Stamp {
  id?: string;
  subtype?: string;
  rect?: number[];
  hasAppearance?: boolean;
  annotationFlags?: number;
}
interface PageGeometry {
  width: number;
  convertToViewportRectangle(rect: number[]): number[];
}

export function folioStampId(stamps: Stamp[], viewport: PageGeometry) {
  const hits = stamps.filter((s) => {
    if (
      !s.id ||
      s.subtype !== "Stamp" ||
      !s.hasAppearance ||
      s.annotationFlags !== 132 ||
      s.rect?.length !== 4
    )
      return false;
    const [x, y, u, v] = viewport.convertToViewportRectangle(s.rect);
    const side = Math.abs(x - u);
    const height = Math.abs(y - v);
    const margin = viewport.width - Math.max(x, u);
    // Selo quadrado, afastado 1/5 da lateral e do topo, inclusive em páginas giradas.
    return (
      side > 0 &&
      Math.abs(height / side - 1) < 0.01 &&
      Math.abs(margin / side - 0.2) < 0.01 &&
      Math.abs(Math.min(y, v) / side - 0.2) < 0.01
    );
  });
  return hits.length === 1 ? hits[0]?.id : undefined;
}

interface StampOps {
  beginAnnotation?: number;
  endAnnotation?: number;
  paintImageXObject?: number;
  showText?: number;
}

export function readFolioStamp(
  id: string | undefined,
  list: { fnArray: number[]; argsArray: unknown[][] },
  ops: StampOps,
) {
  if (
    !id ||
    ops.beginAnnotation == null ||
    ops.endAnnotation == null ||
    ops.showText == null ||
    ops.paintImageXObject == null
  )
    return;
  const start = list.fnArray.findIndex(
    (op, i) => op === ops.beginAnnotation && list.argsArray[i]?.[0] === id,
  );
  if (start < 0) return;
  let seal = false;
  let digits = "";
  for (let i = start + 1; i < list.fnArray.length; i++) {
    const op = list.fnArray[i];
    if (op === ops.beginAnnotation) return;
    if (op === ops.endAnnotation)
      return seal && /^[1-9]\d{0,6}$/.test(digits) ? Number(digits) : undefined;
    if (op === ops.paintImageXObject) seal = true;
    if (op !== ops.showText) continue;
    const glyphs = list.argsArray[i]?.[0];
    if (digits || !Array.isArray(glyphs) || !glyphs.length || glyphs.length > 7) return;
    for (const g of glyphs) {
      if (typeof g?.unicode !== "string" || !/^\d$/.test(g.unicode)) return;
      digits += g.unicode;
    }
  }
}
