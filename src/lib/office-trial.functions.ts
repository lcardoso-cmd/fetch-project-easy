import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const plain = z.string().trim().regex(/^[^<>\r\n]*$/u);
export const registerInterest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    name: plain.min(2).max(100),
    email: z.string().trim().max(254).email().toLowerCase(),
    office: plain.max(120),
    website: z.literal(""),
  }).parse(input))
  .handler(async ({ data }) => {
    const { recordInterest } = await import("./office-trial.server");
    return recordInterest(data);
  });

export const trialList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    page: z.number().int().min(0).max(10000), reviewed: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { staffRequests } = await import("./office-trial.server");
    const table = await staffRequests(context.userId);
    let q = table.select("id,created_at,name,office,email,reviewed_at", { count: "exact" });
    q = data.reviewed ? q.not("reviewed_at", "is", null) : q.is("reviewed_at", null);
    const { data: rows, count, error } = await q.order("created_at", { ascending: false })
      .range(data.page * 10, data.page * 10 + 9);
    if (error) throw new Error("Falha ao carregar cadastros.");
    return { rows: (rows ?? []) as Array<{ id: string; created_at: string; name: string; office: string | null; email: string }>, count: Number(count ?? 0) };
  });

export const reviewTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), reviewed: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { staffRequests } = await import("./office-trial.server");
    const table = await staffRequests(context.userId);
    const { error } = await table.update({ reviewed_at: data.reviewed ? new Date().toISOString() : null })
      .eq("id", data.id).select("id").single();
    if (error) throw new Error("Falha ao atualizar cadastro.");
    return { ok: true };
  });
