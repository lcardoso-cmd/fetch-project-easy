import type { Citation } from "../chat-rag.server";

export function pageWithinFile(page: number | null, offset: number, size?: number | null) {
  if (!page || !Number.isInteger(page) || !Number.isInteger(offset) || offset < 0) return null;
  const local = page - offset;
  if (local < 1 || (size != null && local > size)) return null;
  return local;
}

// A folha impressa pode diferir do número da página do PDF. A simples soma
// de deslocamentos não a comprova. Só aceitar numeração conferida na origem.
export function verifiedFolio(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== "object") return null;
  const m = metadata as Record<string, unknown>;
  return m.folio_verified === true &&
    typeof m.folio === "number" &&
    Number.isSafeInteger(m.folio) &&
    m.folio > 0
    ? m.folio
    : null;
}

export function storeCitation(c: Citation) {
  return {
    ref: c.ref,
    chunk_id: c.chunk_id,
    document_id: c.document_id,
    filename: c.filename,
    group_key: c.group_key,
    base_filename: c.base_filename,
    part_index: c.part_index,
    part_count: c.part_count,
    page: c.page,
    page_in_part: c.page_in_part,
    folio: c.folio,
    location: c.location,
    snippet: c.snippet.slice(0, 600),
    source_kind: c.source_kind,
    is_context: c.is_context,
  };
}
