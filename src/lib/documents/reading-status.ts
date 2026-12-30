// Os registros antigos têm duas redações. Mantemos a ação de OCR para ambos.
export function pendingImages(status: string) {
  if (!status.startsWith("partial:")) return 0;
  const matched = status.match(
    /(\d+) (?:página\(s\) (?:são imagem|sem texto suficiente)|páginas? pendentes? de leitura por imagem)/,
  );
  return Number(matched?.[1] ?? 0);
}

export function partialReadingStatus(total: number, pending: number) {
  const pages = total === 1 ? "página analisada" : "páginas analisadas";
  const remaining = pending === 1 ? "página pendente" : "páginas pendentes";
  return `partial: ${total} ${pages} · ${pending} ${remaining} de leitura por imagem.`;
}

export function readingSummary(rows: { processing_status: string | null }[]) {
  const complete = rows.filter((row) => row.processing_status === "ready").length;
  const partial = rows.filter((row) => row.processing_status?.startsWith("partial")).length;
  return { complete, partial };
}

export function activityTitle(job?: { status: string; stalled: boolean }) {
  if (job?.stalled) return "Leitura interrompida";
  if (job?.status === "running") return "Em leitura agora";
  return "Aguardando na fila";
}
