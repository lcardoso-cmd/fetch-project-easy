import { expect, it } from "vitest";
import { isJobActive, isQueueIdle, STALE_MS } from "./queue-state";

const now = Date.parse("2026-12-30T15:05:00Z");
const old = new Date(now - STALE_MS - 1).toISOString();
const current = new Date(now).toISOString();
const queued = {
  status: "queued", updated_at: old, heartbeat_at: null,
  locked_at: null, started_at: null, created_at: old,
};

it("indica espera sem atividade somente após cinco minutos", () => {
  expect(isQueueIdle([], now)).toBe(false);
  expect(isQueueIdle([queued], now)).toBe(true);
  expect(isQueueIdle([queued, { ...queued, updated_at: current }], now)).toBe(false);
});

it("distingue a fila parada de um trabalho com sinal recente", () => {
  const active = { ...queued, status: "running", heartbeat_at: current };
  expect(isJobActive(active, now)).toBe(true);
  expect(isQueueIdle([queued, active], now)).toBe(false);
  expect(isQueueIdle([queued, { ...active, heartbeat_at: old }], now)).toBe(true);
  expect(isJobActive({ ...active, heartbeat_at: null, locked_at: current }, now)).toBe(true);
});
