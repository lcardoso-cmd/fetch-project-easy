import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export async function checkProposalScope(
  ctx: { supabase: SupabaseClient<Database>; organizationId: string; userId: string },
  id: string,
  permission: "crm.view" | "crm.proposals_create" | "crm.proposals_share",
) {
  const { data: allowed, error } = await ctx.supabase.rpc("has_org_permission", {
    _user_id: ctx.userId,
    _organization_id: ctx.organizationId,
    _permission: permission,
  });
  if (error || !allowed) throw new Error("Acesso à proposta não autorizado.");
  const { data } = await ctx.supabase
    .from("proposals")
    .select("id,status,owner_user_id")
    .eq("organization_id", ctx.organizationId)
    .eq("id", id)
    .maybeSingle();
  if (!data) throw new Error("Proposta não disponível.");
  if (permission !== "crm.view" && data.owner_user_id && data.owner_user_id !== ctx.userId) {
    const manager = await ctx.supabase.rpc("has_org_permission", {
      _user_id: ctx.userId,
      _organization_id: ctx.organizationId,
      _permission: "crm.manage_all",
    });
    if (manager.error || !manager.data)
      throw new Error("Apenas o responsável ou gestor pode alterar a proposta.");
  }
  if (permission !== "crm.view" && ["accepted", "declined", "canceled"].includes(data.status))
    throw new Error("Proposta já encerrada.");
}

export async function checkProposalChild(
  ctx: Parameters<typeof checkProposalScope>[0],
  table: "proposal_versions" | "proposal_shares" | "proposal_attachments",
  id: string,
) {
  const { data, error } = await ctx.supabase
    .from(table)
    .select("proposal_id,created_by_user_id")
    .eq("organization_id", ctx.organizationId)
    .eq("id", id)
    .maybeSingle();
  if (error || !data || (!data.proposal_id && data.created_by_user_id !== ctx.userId))
    throw new Error("Registro não disponível.");
  if (data.proposal_id)
    await checkProposalScope(
      ctx,
      data.proposal_id,
      table === "proposal_shares" ? "crm.proposals_share" : "crm.proposals_create",
    );
}
