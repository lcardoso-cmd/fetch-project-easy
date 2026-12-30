export const STALE_MS = 5 * 60 * 1000;

type Signal = {
  status: string;
  updated_at: string;
  heartbeat_at: string | null;
  locked_at: string | null;
  started_at: string | null;
  created_at: string;
};

export function isJobActive(row: Signal, now: number) {
  const signal = row.heartbeat_at ?? row.locked_at ?? row.started_at ?? row.created_at;
  return row.status === "running" && now - Date.parse(signal) <= STALE_MS;
}

/** A espera de outro documento em execução não caracteriza uma interrupção. */
export function isQueueIdle(rows: Signal[], now: number) {
  const pending = rows.filter((row) => row.status === "queued");
  return (
    pending.length > 0 &&
    !rows.some((row) => isJobActive(row, now)) &&
    pending.every((row) => now - Date.parse(row.updated_at) > STALE_MS)
  );
}
