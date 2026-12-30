import { getRequest } from "@tanstack/react-start/server";
import { getAdmin } from "./billing.server";

const attempts = new Map<string, { until: number; n: number }>();
function allowRequest() {
  const headers = getRequest().headers;
  if (headers.get("sec-fetch-site") === "cross-site") return false;
  const ip = headers.get("cf-connecting-ip") || headers.get("x-real-ip");
  if (!ip) return true;
  const now = Date.now();
  if (attempts.size > 2000) {
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    if (attempts.size > 2000) attempts.delete(attempts.keys().next().value!);
  }
  const current = attempts.get(ip);
  if (!current || current.until <= now) {
    attempts.set(ip, { until: now + 60000, n: 1 });
    return true;
  }
  return ++current.n <= 8;
}

export async function recordInterest({ name, email, office }: { name: string; email: string; office: string }) {
  if (!allowRequest()) return { ok: false };
  const admin = await getAdmin();
  // A duplicate request must not disclose, overwrite or reopen a prior registration.
  const { error } = await admin.from("office_trial_requests")
    .insert({ name, email, office: office || null });
  return { ok: Boolean(!error || error.code === "23505") };
}

export async function staffRequests(userId: string) {
  const admin = await getAdmin();
  const { data, error } = await admin.from("user_capabilities")
    .select("capability").eq("user_id", userId)
    .in("capability", ["platform_admin", "super_admin"]).limit(1);
  if (error || !data?.length) throw new Error("Acesso restrito.");
  return admin.from("office_trial_requests");
}
