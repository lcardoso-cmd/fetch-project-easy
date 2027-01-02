/** A stale selection is explicit: never turn it into a wider implicit search. */
export function unavailableSelectedIds(selected: ReadonlySet<string>, readyIds: readonly string[]): string[] {
  const ready = new Set(readyIds);
  return [...selected].filter((id) => !ready.has(id));
}

/** Allow removal even if a selected document has disappeared or is being re-read. */
export function toggleReadySelection(
  selected: Set<string>, id: string, readyIds: readonly string[],
): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else if (readyIds.includes(id)) next.add(id);
  return next;
}

/** Initial convenience must not override an explicit choice, including no documents. */
export function addFreshReadySelection(
  selected: Set<string>, freshReadyIds: readonly string[], explicitSelection: boolean,
): Set<string> {
  if (explicitSelection || freshReadyIds.length === 0) return selected;
  return new Set([...selected, ...freshReadyIds]);
}
