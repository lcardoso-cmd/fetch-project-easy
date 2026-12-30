import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOrg } from "./org-middleware";
import { parseOab } from "./publications/radar";

export const saveRadarOab = createServerFn({ method: "POST" })
  .middleware([requireOrg])
  .inputValidator((v: unknown) =>
    z.object({ number: z.string().max(15), uf: z.string().length(2) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const reg = parseOab(data.number, data.uf);
    if (!reg) throw new Error("Informe a UF e o número da OAB, com até sete dígitos.");
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .update({ oab_number: reg.key })
      .eq("id", context.userId)
      .select("oab_number")
      .single();
    if (error || !profile) throw new Error("Não foi possível atualizar o perfil.");
    return profile;
  });

export const getRadarPage = createServerFn({ method: "POST" })
  .middleware([requireOrg])
  .inputValidator((v: unknown) =>
    z
      .object({
        days: z.union([z.literal(7), z.literal(15), z.literal(30)]),
        end: z.string().regex(/^\d{4}-\d\d-\d\d$/),
        page: z.number().int().min(1).max(1000),
        expected: z.string().max(12),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .select("oab_number")
      .eq("id", context.userId)
      .single();
    if (error) throw new Error("Não foi possível consultar o seu perfil.");
    const reg = parseOab(profile.oab_number);
    if (!reg || reg.key !== data.expected)
      throw new Error("A inscrição mudou. Atualize a página para consultar sua OAB.");
    const { findDjenCases } = await import("./publications/radar.server");
    return findDjenCases(reg.key, data.days, data.end, data.page);
  });
