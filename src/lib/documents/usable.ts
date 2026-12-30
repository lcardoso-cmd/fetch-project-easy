export function isDocUsable(status: string | null | undefined): boolean {
  return status === "ready" || Boolean(status?.startsWith("partial"));
}
export function isReading(status: string | null | undefined): boolean {
  return Boolean(
    status &&
    !isDocUsable(status) &&
    !status.startsWith("error") &&
    !["failed", "empty", "no_content", "cancelled", "paused"].includes(status),
  );
}

/** Uma leitura finalizada pode não ter produzido fontes para a resposta. */
export function withIndexStatus<
  T extends {
    processing_status: string;
    document_chunks: { count: number }[];
  },
>(row: T) {
  const { document_chunks, ...document } = row;
  const count = document_chunks?.[0]?.count ?? 0;
  return {
    ...document,
    processing_status:
      isDocUsable(row.processing_status) && count === 0 ? "empty" : row.processing_status,
    indexed_chunks: count,
  };
}
