import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireOrgPermission } from "@/lib/org-middleware";
import {
  ORG_PERMISSIONS,
  ORG_ROLES,
  ORG_ROLE_LABELS,
  OWNER_ONLY_GRANTABLE,
  canAssignRole,
  effectivePermissions,
  type OrgPermission,
  type OrgRole,
} from "@/lib/org-permissions";

const RoleSchema = z.enum(ORG_ROLES);
const PermissionSchema = z.enum(ORG_PERMISSIONS);

type AdminClient = {
  from: (t: string) => any;
};

async function admin(): Promise<AdminClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as AdminClient;
}

async function audit(
  organizationId: string,
  actorUserId: string,
  action: string,
  targetUserId: string | null,
  metadata: Record<string, unknown>,
) {
  const db = await admin();
  await db.from("organization_audit_log").insert({
    organization_id: organizationId,
    actor_user_id: actorUserId,
    action,
    target_user_id: targetUserId,
    metadata,
  });
}

/** Papel do usuário na organização ativa (null se não for membro ativo). */
async function roleOf(
  supabase: any,
  organizationId: string,
  userId: string,
): Promise<OrgRole | null> {
  const { data } = await supabase
    .from("organization_memberships")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  return (data?.role as OrgRole) ?? null;
}

export type OrgTeamMember = {
  user_id: string;
  name: string;
  role: OrgRole;
  role_label: string;
  permissions: OrgPermission[];
  overrides: Array<{ permission: OrgPermission; granted: boolean }>;
  is_me: boolean;
};

export type OrgTeamInvitation = {
  id: string;
  email: string;
  role: OrgRole;
  role_label: string;
  status: string;
  expires_at: string;
  created_at: string;
};

export const listOrgTeam = createServerFn({ method: "GET" })
  .middleware([requireOrgPermission("members.view")])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data: canInvite, error: inviteError } = await context.supabase.rpc(
      "has_org_permission",
      {
        _organization_id: orgId,
        _user_id: context.userId,
        _permission: "members.invite",
      },
    );
    if (inviteError) throw new Error("Não foi possível verificar as permissões de convite.");
    const [membersRes, permsRes, invitesRes] = await Promise.all([
      context.supabase
        .from("organization_memberships")
        .select("user_id, role, created_at")
        .eq("organization_id", orgId)
        .eq("status", "active"),
      context.supabase
        .from("organization_member_permissions")
        .select("user_id, permission, granted")
        .eq("organization_id", orgId),
      canInvite
        ? (await admin())
            .from("organization_invitations")
            .select("id, email, role, status, expires_at, created_at")
            .eq("organization_id", orgId)
            .eq("status", "pending")
            .order("created_at", { ascending: false })
        : { data: [], error: null },
    ]);
    if (permsRes.error || invitesRes.error)
      throw new Error("Não foi possível carregar os acessos da equipe.");
    if (membersRes.error) throw new Error(membersRes.error.message);

    const rows = (membersRes.data ?? []) as Array<{ user_id: string; role: OrgRole }>;
    const ids = rows.map((r) => r.user_id);
    const { data: profiles } = ids.length
      ? await context.supabase.from("profiles").select("id, full_name").in("id", ids)
      : { data: [] as Array<{ id: string; full_name: string | null }> };
    const nameById = new Map(
      ((profiles ?? []) as Array<{ id: string; full_name: string | null }>).map(
        (p) => [p.id, p.full_name?.trim() || null] as const,
      ),
    );

    const overridesByUser = new Map<
      string,
      Array<{ permission: OrgPermission; granted: boolean }>
    >();
    for (const o of (permsRes.data ?? []) as Array<{
      user_id: string;
      permission: OrgPermission;
      granted: boolean;
    }>) {
      const list = overridesByUser.get(o.user_id) ?? [];
      list.push({ permission: o.permission, granted: o.granted });
      overridesByUser.set(o.user_id, list);
    }

    const members: OrgTeamMember[] = rows
      .map((r) => {
        const overrides = overridesByUser.get(r.user_id) ?? [];
        return {
          user_id: r.user_id,
          name: nameById.get(r.user_id) ?? "Integrante sem nome",
          role: r.role,
          role_label: ORG_ROLE_LABELS[r.role] ?? r.role,
          permissions: effectivePermissions(r.role, overrides),
          overrides,
          is_me: r.user_id === context.userId,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    const invitations: OrgTeamInvitation[] = (
      (invitesRes.data ?? []) as Array<{
        id: string;
        email: string;
        role: OrgRole;
        status: string;
        expires_at: string;
        created_at: string;
      }>
    ).map((i) => ({ ...i, role_label: ORG_ROLE_LABELS[i.role] ?? i.role }));

    const myRole = await roleOf(context.supabase, orgId, context.userId);

    return {
      organization_id: orgId,
      my_role: myRole,
      assignable_roles: ORG_ROLES.filter((r) => canAssignRole(myRole, r)),
      members,
      invitations,
    };
  });

export const inviteOrgMember = createServerFn({ method: "POST" })
  .middleware([requireOrgPermission("members.invite")])
  .inputValidator((i: unknown) =>
    z
      .object({
        office: z.string().uuid(),
        email: z.string().trim().email().toLowerCase(),
        role: RoleSchema,
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    if (data.office !== context.organizationId)
      throw new Error("O escritório ativo mudou. Atualize a página.");
    const orgId = context.organizationId;
    const myRole = await roleOf(context.supabase, orgId, context.userId);
    if (!canAssignRole(myRole, data.role)) {
      throw new Error(
        `Seu papel não permite convidar alguém como «${ORG_ROLE_LABELS[data.role]}».`,
      );
    }

    const db = await admin();
    const { data: pending, error: lookupError } = await db
      .from("organization_invitations")
      .select("id, role, token")
      .eq("organization_id", orgId)
      .eq("email", data.email)
      .eq("status", "pending")
      .maybeSingle();
    if (lookupError) throw new Error("Não foi possível conferir o convite existente.");
    const token = crypto.randomUUID().replace(/-/g, "");
    if (pending) {
      if (!canAssignRole(myRole, pending.role))
        throw new Error("Somente o titular pode renovar este convite.");
      const { error } = await db
        .from("organization_invitations")
        .update({
          token,
          role: data.role,
          invited_by_user_id: context.userId,
          expires_at: new Date(Date.now() + 14 * 864e5).toISOString(),
        })
        .eq("id", pending.id)
        .eq("organization_id", orgId)
        .eq("token", pending.token)
        .eq("status", "pending")
        .select("id")
        .single();
      if (error) throw new Error("O convite mudou. Atualize a equipe.");
      await audit(orgId, context.userId, "invitation.resent", null, {
        email: data.email,
        role: data.role,
      });
      return { token, reused: true };
    }
    const { error } = await db.from("organization_invitations").insert({
      organization_id: orgId,
      email: data.email,
      role: data.role,
      token,
      invited_by_user_id: context.userId,
    });
    if (error) throw new Error(error.message);
    await audit(orgId, context.userId, "invitation.created", null, {
      email: data.email,
      role: data.role,
    });
    return { token, reused: false };
  });

export const revokeOrgInvitation = createServerFn({ method: "POST" })
  .middleware([requireOrgPermission("members.invite")])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { data: inv } = await db
      .from("organization_invitations")
      .select("id, email, organization_id, role, token")
      .eq("id", data.id)
      .eq("organization_id", context.organizationId)
      .maybeSingle();
    if (!inv) throw new Error("Convite não encontrado nesta organização.");
    if (
      !canAssignRole(
        await roleOf(context.supabase, context.organizationId, context.userId),
        inv.role,
      )
    ) {
      throw new Error("Você não pode revogar este convite.");
    }
    const { error } = await db
      .from("organization_invitations")
      .update({ status: "revoked" })
      .eq("status", "pending")
      .eq("token", inv.token)
      .eq("id", data.id)
      .eq("organization_id", context.organizationId)
      .select("id")
      .single();
    if (error) throw new Error("Convite indisponível. Atualize a equipe.");
    await audit(context.organizationId, context.userId, "invitation.revoked", null, {
      email: inv.email,
    });
    return { ok: true };
  });

export const updateOrgMemberRole = createServerFn({ method: "POST" })
  .middleware([requireOrgPermission("members.manage")])
  .inputValidator((i: unknown) =>
    z.object({ user_id: z.string().uuid(), role: RoleSchema }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    if (data.user_id === context.userId) {
      throw new Error("Você não pode alterar o seu próprio papel.");
    }
    const myRole = await roleOf(context.supabase, orgId, context.userId);
    const targetRole = await roleOf(context.supabase, orgId, data.user_id);
    if (!targetRole) throw new Error("Integrante não encontrado nesta organização.");
    if (!canAssignRole(myRole, data.role) || !canAssignRole(myRole, targetRole)) {
      throw new Error("Seu papel não permite alterar este integrante.");
    }

    const { error } = await (await admin())
      .from("organization_memberships")
      .update({ role: data.role })
      .eq("organization_id", orgId)
      .eq("user_id", data.user_id)
      .eq("role", targetRole)
      .eq("status", "active")
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await audit(orgId, context.userId, "member.role_changed", data.user_id, {
      from: targetRole,
      to: data.role,
    });
    return { ok: true };
  });

export const removeOrgMember = createServerFn({ method: "POST" })
  .middleware([requireOrgPermission("members.manage")])
  .inputValidator((i: unknown) => z.object({ user_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    if (data.user_id === context.userId) {
      throw new Error("Você não pode remover o seu próprio acesso.");
    }
    const myRole = await roleOf(context.supabase, orgId, context.userId);
    const targetRole = await roleOf(context.supabase, orgId, data.user_id);
    if (!targetRole) throw new Error("Integrante não encontrado nesta organização.");
    if (!canAssignRole(myRole, targetRole)) {
      throw new Error("Seu papel não permite remover este integrante.");
    }

    // O gatilho do banco impede a remoção do último titular.
    const { error } = await (await admin())
      .from("organization_memberships")
      .update({ status: "revoked" })
      .eq("organization_id", orgId)
      .eq("user_id", data.user_id)
      .eq("role", targetRole)
      .eq("status", "active")
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await audit(orgId, context.userId, "member.revoked", data.user_id, { role: targetRole });
    return { ok: true };
  });

export const setOrgMemberPermission = createServerFn({ method: "POST" })
  .middleware([requireOrgPermission("permissions.manage")])
  .inputValidator((i: unknown) =>
    z
      .object({
        user_id: z.string().uuid(),
        permission: PermissionSchema,
        /** true concede, false revoga, null volta ao padrão do papel. */
        granted: z.boolean().nullable(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    if (data.user_id === context.userId) {
      throw new Error("Você não pode alterar as suas próprias permissões.");
    }
    const myRole = await roleOf(context.supabase, orgId, context.userId);
    if (OWNER_ONLY_GRANTABLE.includes(data.permission) && myRole !== "owner") {
      throw new Error("Somente o titular pode conceder permissões de cobrança e contratação.");
    }
    const targetRole = await roleOf(context.supabase, orgId, data.user_id);
    if (!targetRole) throw new Error("Integrante não encontrado nesta organização.");
    if (!canAssignRole(myRole, targetRole)) {
      throw new Error("Seu papel não permite alterar as permissões deste integrante.");
    }

    const db = await admin();
    if (data.granted === null) {
      const { error } = await db
        .from("organization_member_permissions")
        .delete()
        .eq("organization_id", orgId)
        .eq("user_id", data.user_id)
        .eq("permission", data.permission);
      if (error) throw new Error("Não foi possível restaurar a permissão.");
    } else {
      const { error } = await db.from("organization_member_permissions").upsert(
        {
          organization_id: orgId,
          user_id: data.user_id,
          permission: data.permission,
          granted: data.granted,
          granted_by_user_id: context.userId,
        },
        { onConflict: "organization_id,user_id,permission" },
      );
      if (error) throw new Error(error.message);
    }
    await audit(orgId, context.userId, "permission.changed", data.user_id, {
      permission: data.permission,
      granted: data.granted,
    });
    return { ok: true };
  });

/** Consulta pública mínima de um convite (a página de convite é pública). */
export const peekOrgInvitation = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => z.object({ token: z.string().min(10).max(120) }).parse(i))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: inv, error: lookupError } = await db
      .from("organization_invitations")
      .select("email, role, status, expires_at, organization_id")
      .eq("token", data.token)
      .maybeSingle();
    if (lookupError) throw new Error("Não foi possível consultar o convite.");
    if (!inv) return null;
    const { data: org } = await db
      .from("organizations")
      .select("name")
      .eq("id", inv.organization_id)
      .maybeSingle();
    const expired = new Date(inv.expires_at as string).getTime() < Date.now();
    return {
      email: inv.email as string,
      role: inv.role as OrgRole,
      role_label: ORG_ROLE_LABELS[inv.role as OrgRole],
      status: expired && inv.status === "pending" ? "expired" : (inv.status as string),
      organization_name: (org?.name as string) ?? "Organização",
    };
  });

export const createInvitedUser = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) =>
    z
      .object({
        token: z.string().min(10).max(120),
        full_name: z.string().trim().min(2).max(160),
        password: z.string().min(8).max(128),
      })
      .parse(i),
  )
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: inv } = await db
      .from("organization_invitations")
      .select("id, email, status, expires_at")
      .eq("token", data.token)
      .maybeSingle();

    if (!inv || inv.status !== "pending") {
      throw new Error("Este convite não está disponível.");
    }
    if (new Date(inv.expires_at as string).getTime() < Date.now()) {
      throw new Error("Este convite expirou. Peça um novo ao administrador.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: (inv.email as string).toLowerCase(),
      password: data.password,
      email_confirm: false,
      user_metadata: { full_name: data.full_name },
    });
    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes("already") || message.includes("registered")) {
        throw new Error("Este e-mail já possui conta. Entre com sua senha para aceitar o convite.");
      }
      throw new Error("Não foi possível criar a conta deste convite.");
    }
    if (!created.user) throw new Error("Não foi possível criar a conta deste convite.");

    return { email: (inv.email as string).toLowerCase() };
  });

export const acceptOrgInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ token: z.string().min(10).max(120) }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { data: inv } = await db
      .from("organization_invitations")
      .select("id, organization_id, email, role, status, expires_at")
      .eq("token", data.token)
      .maybeSingle();
    if (!inv) throw new Error("Convite inválido.");
    if (inv.status !== "pending" || !(Date.parse(inv.expires_at) > Date.now())) {
      throw new Error("Convite indisponível ou expirado. Peça outro ao responsável.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: account, error: authError } = await supabaseAdmin.auth.admin.getUserById(
      context.userId,
    );
    if (
      authError ||
      !account.user?.email_confirmed_at ||
      account.user.id !== context.userId ||
      account.user.email?.toLowerCase() !== inv.email.toLowerCase()
    ) {
      throw new Error("Entre com o e-mail confirmado do convite.");
    }
    const { data: existing, error: lookupError } = await db
      .from("organization_memberships")
      .select("id, status")
      .eq("organization_id", inv.organization_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (lookupError) throw new Error("Não foi possível verificar o vínculo com o escritório.");
    const now = new Date().toISOString();
    const { data: claim, error: claimError } = await db
      .from("organization_invitations")
      .update({ status: "accepted", accepted_at: now, accepted_by_user_id: context.userId })
      .eq("id", inv.id)
      .eq("token", data.token)
      .eq("status", "pending")
      .gt("expires_at", now)
      .select("*")
      .single();
    if (claimError) throw new Error("Convite indisponível. Confira o link mais recente.");
    // Antes da migração 0004 o servidor conclui o vínculo após reservar o convite.
    if (!claim.membership_applied_at && (!existing || existing.status !== "active")) {
      const org = inv.organization_id;
      if (existing) {
        for (const table of ["organization_member_permissions", "case_access"]) {
          const { error } = await db
            .from(table)
            .delete()
            .eq("organization_id", org)
            .eq("user_id", context.userId);
          if (error) throw new Error("Acesso anterior não encerrado. Solicite outro convite.");
        }
      }
      const membership = { role: inv.role, status: "active" };
      const { error } = existing
        ? await db
            .from("organization_memberships")
            .update(membership)
            .eq("id", existing.id)
            .eq("status", "revoked")
            .select("id")
            .single()
        : await db
            .from("organization_memberships")
            .insert({ ...membership, organization_id: org, user_id: context.userId });
      if (error) throw new Error("Vínculo não concluído. Solicite outro convite ao escritório.");
    }
    await audit(inv.organization_id, context.userId, "invitation.accepted", context.userId, {
      email: inv.email,
      role: inv.role,
    });
    const { rememberOffice } = await import("./office-choice.server");
    rememberOffice(context.userId, inv.organization_id);
    return { organization_id: inv.organization_id as string };
  });

const memberSchema = z.object({ user_id: z.string().uuid(), office: z.string().uuid() });

async function checkMember(
  context: { organizationId: string; userId: string; supabase: unknown },
  data: { office: string; user_id: string },
) {
  if (context.organizationId !== data.office || context.userId === data.user_id)
    throw new Error("Confira o escritório e o integrante selecionados.");
  const [actor, target] = await Promise.all([
    roleOf(context.supabase, data.office, context.userId),
    roleOf(context.supabase, data.office, data.user_id),
  ]);
  if (!target || !canAssignRole(actor, target))
    throw new Error("Integrante indisponível para gestão.");
}

export const memberCases = createServerFn({ method: "GET" })
  .middleware([requireOrgPermission("members.manage"), requireOrgPermission("cases.manage_all")])
  .inputValidator((v: unknown) => memberSchema.parse(v))
  .handler(async ({ data, context }) => {
    await checkMember(context, data);
    const [cases, grants] = await Promise.all([
      context.supabase
        .from("cases")
        .select("id, title, case_number, created_by_user_id")
        .eq("organization_id", data.office)
        .order("title"),
      context.supabase
        .from("case_access")
        .select("case_id, access_level")
        .eq("organization_id", data.office)
        .eq("user_id", data.user_id),
    ]);
    if (cases.error || grants.error) throw new Error("Não foi possível consultar os casos.");
    const byCase = new Map(grants.data.map((g) => [g.case_id, g.access_level]));
    return cases.data.map((c) => ({
      id: c.id,
      title: c.title,
      number: c.case_number,
      author: c.created_by_user_id === data.user_id,
      level: byCase.get(c.id) ?? "none",
    }));
  });

export const changeMemberCase = createServerFn({ method: "POST" })
  .middleware([requireOrgPermission("members.manage"), requireOrgPermission("cases.manage_all")])
  .inputValidator((v: unknown) =>
    memberSchema
      .extend({
        case_id: z.string().uuid(),
        level: z.enum(["none", "viewer", "editor"]),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await checkMember(context, data);
    const { data: record, error } = await context.supabase
      .from("cases")
      .select("created_by_user_id")
      .eq("id", data.case_id)
      .eq("organization_id", data.office)
      .single();
    if (error || record.created_by_user_id === data.user_id)
      throw new Error("Caso indisponível ou integrante autor do caso.");
    const access = () => context.supabase.from("case_access");
    const target = { organization_id: data.office, case_id: data.case_id, user_id: data.user_id };
    const { data: existing, error: readError } = await access()
      .select("id,access_level")
      .match(target)
      .maybeSingle();
    if (readError || existing?.access_level === "manager")
      throw new Error("Acesso protegido ou indisponível.");
    const change =
      data.level === "none"
        ? await access().delete().match(target).neq("access_level", "manager").select("id").single()
        : existing
          ? await access()
              .update({ access_level: data.level, granted_by_user_id: context.userId })
              .match(target)
              .eq("access_level", existing.access_level)
              .select("id")
              .single()
          : await access().insert({
              ...target,
              access_level: data.level,
              granted_by_user_id: context.userId,
            });
    if (change.error) throw new Error("A alteração não foi confirmada. Atualize a equipe.");
    await audit(data.office, context.userId, "member.case_changed", data.user_id, {
      case_id: data.case_id,
      from: existing?.access_level ?? "none",
      to: data.level,
    });
    return { ok: true };
  });
