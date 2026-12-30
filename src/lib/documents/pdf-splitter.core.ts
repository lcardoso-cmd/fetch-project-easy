import { OCR_MAX_FILE_BYTES } from "./pdf-limits";
/**
 * Lógica pura de divisão de PDFs — usada pelo Web Worker e pelos testes.
 * Mantida separada para poder ser validada fora do navegador.
 */

export interface SplitPart {
  bytes: Uint8Array;
  filename: string;
  pageCount: number;
  partIndex: number;
  partCount: number;
  pageOffset: number;
}

export interface SplitPlanRange {
  start: number; // índice de página (0-based) inclusivo
  end: number; // índice de página (0-based) exclusivo
  partIndex: number;
  partCount: number;
}

// O tamanho médio só orienta o primeiro corte. A conferência usa os bytes reais.
export const DEFAULT_TARGET_PART_BYTES = OCR_MAX_FILE_BYTES;

/** Calcula as faixas de páginas de cada parte, equilibrando os tamanhos. */
export function planSplit(
  totalPages: number,
  maxPartPages: number,
  minSplitPages: number,
  fileSizeBytes = 0,
  targetPartBytes = DEFAULT_TARGET_PART_BYTES,
): SplitPlanRange[] {
  if (totalPages <= 0) return [];

  const pagePartCount =
    maxPartPages > 0 && totalPages > minSplitPages && totalPages > maxPartPages
      ? Math.ceil(totalPages / maxPartPages)
      : 1;
  // O tamanho prevalece inclusive quando o usuário desativa a divisão por
  // páginas: arquivos acima do limite seguro ainda precisam ser fragmentados.
  const sizePartCount =
    targetPartBytes > 0 && fileSizeBytes > targetPartBytes
      ? Math.ceil(fileSizeBytes / targetPartBytes)
      : 1;
  const partCount = Math.min(totalPages, Math.max(pagePartCount, sizePartCount));

  if (partCount <= 1) {
    return [{ start: 0, end: totalPages, partIndex: 1, partCount: 1 }];
  }
  const ranges: SplitPlanRange[] = [];
  const basePartSize = Math.floor(totalPages / partCount);
  const largerParts = totalPages % partCount;
  let cursor = 0;
  for (let i = 0; i < partCount; i++) {
    const start = cursor;
    const end = start + basePartSize + (i < largerParts ? 1 : 0);
    ranges.push({ start, end, partIndex: i + 1, partCount });
    cursor = end;
  }
  return ranges;
}

export function partFilename(original: string, index: number, count: number) {
  const base = original.replace(/\.pdf$/i, "");
  return count <= 1 ? original : `${base} — parte ${index} de ${count}.pdf`;
}

type PdfSource = import("pdf-lib").PDFDocument;
type PdfLibrary = typeof import("pdf-lib").PDFDocument;

export async function serializeRange(source: PdfSource, range: SplitPlanRange, pdf: PdfLibrary) {
  const out = await pdf.create();
  const indices = Array.from({ length: range.end - range.start }, (_, i) => range.start + i);
  for (const page of await out.copyPages(source, indices)) out.addPage(page);
  return out.save();
}

// Uma seção digitalizada pode ser muito mais pesada que outra com o mesmo
// número de páginas. Medir antes de anunciar a contagem e os deslocamentos.
// Não guardar as partes em memória durante o planejamento.
export async function checkPartSizes(
  ranges: SplitPlanRange[],
  measure: (range: SplitPlanRange) => Promise<number>,
  limit = OCR_MAX_FILE_BYTES,
) {
  const parts: SplitPlanRange[] = [];
  async function visit(range: SplitPlanRange) {
    if (range.end - range.start <= 1 || (await measure(range)) <= limit) {
      parts.push(range);
      return;
    }
    const mid = Math.floor((range.start + range.end) / 2);
    await visit({ ...range, end: mid });
    await visit({ ...range, start: mid });
  }
  for (const r of ranges) await visit(r);
  return parts.map((r, i) => ({ ...r, partIndex: i + 1, partCount: parts.length }));
}

export async function measuredSplit(
  source: PdfSource,
  pdf: PdfLibrary,
  size: number,
  maxPages: number,
  minPages: number,
  target: number,
) {
  const limit = target > 0 ? Math.min(target, OCR_MAX_FILE_BYTES) : OCR_MAX_FILE_BYTES;
  const ranges = planSplit(source.getPageCount(), maxPages, minPages, size, limit);
  if (ranges.length <= 1) return ranges;
  return checkPartSizes(
    ranges,
    async (r) => (await serializeRange(source, r, pdf)).byteLength,
    limit,
  );
}

/** Divide um PDF em partes reais. `PDFDocument` vem de pdf-lib. */
export async function splitPdfBytes(
  bytes: Uint8Array,
  filename: string,
  maxPartPages: number,
  minSplitPages: number,
  PDFDocument: typeof import("pdf-lib").PDFDocument,
  targetPartBytes = DEFAULT_TARGET_PART_BYTES,
): Promise<{ originalPageCount: number; parts: SplitPart[] }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const ranges = await measuredSplit(
    src,
    PDFDocument,
    bytes.byteLength,
    maxPartPages,
    minSplitPages,
    targetPartBytes,
  );

  if (ranges.length <= 1) {
    return {
      originalPageCount: total,
      parts: [
        {
          bytes,
          filename,
          pageCount: total,
          partIndex: 1,
          partCount: 1,
          pageOffset: 0,
        },
      ],
    };
  }

  const parts: SplitPart[] = [];
  for (const range of ranges) {
    parts.push({
      bytes: await serializeRange(src, range, PDFDocument),
      filename: partFilename(filename, range.partIndex, range.partCount),
      pageCount: range.end - range.start,
      partIndex: range.partIndex,
      partCount: range.partCount,
      pageOffset: range.start,
    });
  }
  return { originalPageCount: total, parts };
}
