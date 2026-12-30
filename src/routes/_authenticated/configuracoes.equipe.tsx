import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FolderKanban, Loader2, Mail, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  memberCases,
  changeMemberCase,
  listOrgTeam,
  inviteOrgMember,
  revokeOrgInvitation,
  updateOrgMemberRole,
  removeOrgMember,
  setOrgMemberPermission,
} from "@/lib/org-team.functions";
import {
  ORG_PERMISSION_GROUPS,
  ORG_PERMISSION_LABELS,
  ORG_ROLE_DEFAULT_PERMISSIONS,
  ORG_ROLE_LABELS,
  OWNER_ONLY_GRANTABLE,
  type OrgPermission,
  type OrgRole,
} from "@/lib/org-permissions";
import { PageHeader } from "@/components/page-header";
import { useAccess } from "@/hooks/use-access";

export const Route = createFileRoute("/_authenticated/configuracoes/equipe")({
  head: () => ({
    meta: [
      { title: "Equipe e permissões — JurisMind" },
      {
        name: "description",
        content:
          "Convide integrantes, defina papéis e ajuste permissões do escritório no JurisMind.",
      },
      { property: "og:title", content: "Equipe e permissões — JurisMind" },
      {
        property: "og:description",
        content: "Gestão de papéis, convites e permissões do escritório.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TeamPage,
});

function TeamPage() {
  const qc = useQueryClient();
  const { hasOrgPermission, isOwner, organization } = useAccess();
  const listFn = useServerFn(listOrgTeam);
  const inviteFn = useServerFn(inviteOrgMember);
  const revokeInvFn = useServerFn(revokeOrgInvitation);
  const roleFn = useServerFn(updateOrgMemberRole);
  const removeFn = useServerFn(removeOrgMember);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["org-team", organization?.id],
    queryFn: () => listFn(),
    refetchInterval: 30000,
  });

  const [share, setShare] = useState<{ email: string; url: string } | null>(null);
  const [filter, setFilter] = useState("");
  const members = (data?.members ?? []).filter((m) =>
    (m.name + " " + m.role_label)
      .toLocaleLowerCase("pt-BR")
      .includes(filter.trim().toLocaleLowerCase("pt-BR")),
  );
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("lawyer");

  const assignable = data?.assignable_roles ?? [];
  const canInvite = hasOrgPermission("members.invite") && assignable.length > 0;
  const canManage = hasOrgPermission("members.manage");
  const canManagePermissions = hasOrgPermission("permissions.manage");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["org-team"] });
    qc.invalidateQueries({ queryKey: ["my-access"] });
    qc.invalidateQueries({ queryKey: ["org-members"] });
  };

  const inviteMut = useMutation({
    mutationFn: (values: { email: string; role: OrgRole }) =>
      inviteFn({ data: { ...values, office: data!.organization_id } }),
    onMutate: () => setShare(null),
    onSuccess: (res, values) => {
      setShare({ email: values.email, url: window.location.origin + "/convite/" + res.token });
      toast.success(
        res.reused
          ? "Novo link gerado. O anterior perdeu a validade."
          : "Convite criado. Compartilhe o link.",
      );
      setEmail("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao convidar"),
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => revokeInvFn({ data: { id } }),
    onSuccess: () => {
      setShare(null);
      toast.success("Convite revogado");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao revogar"),
  });

  const roleMut = useMutation({
    mutationFn: (v: { user_id: string; role: OrgRole }) => roleFn({ data: v }),
    onSuccess: () => {
      toast.success("Papel atualizado");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao alterar papel"),
  });

  const removeMut = useMutation({
    mutationFn: (user_id: string) => removeFn({ data: { user_id } }),
    onSuccess: () => {
      toast.success("Acesso removido");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao remover acesso"),
  });

  if (isError)
    return (
      <div role="alert">
        Não foi possível abrir a equipe.{" "}
        <Button variant="outline" onClick={() => refetch()}>
          Tentar novamente
        </Button>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Equipe e acessos"
        subtitle={organization?.name}
        actions={
          data && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
              <span>
                <strong className="mr-1 text-lg tabular-nums text-foreground">
                  {data.members.length}
                </strong>{" "}
                na equipe
              </span>
              {canInvite && (
                <span>
                  <strong className="mr-1 text-lg tabular-nums text-foreground">
                    {data.invitations.length}
                  </strong>{" "}
                  convites pendentes
                </span>
              )}
            </div>
          )
        }
      />
      {canInvite && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Mail className="h-5 w-5" /> Convidar para o escritório
            </CardTitle>
            <CardDescription>
              Compartilhe o link com o convidado. Ele terá 14 dias para entrar com o e-mail
              indicado.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form
              className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(12rem,1fr)_auto] xl:items-end"
              onSubmit={(event) => {
                event.preventDefault();
                const normalized = email.trim().toLowerCase();
                if (
                  data?.invitations.some((i) => i.email.toLowerCase() === normalized) &&
                  !confirm("Substituir o convite pendente e invalidar o link anterior?")
                )
                  return;
                if (
                  role === "owner" &&
                  !confirm(
                    "Conceder poderes de titular, incluindo gestão financeira, a " +
                      normalized +
                      "?",
                  )
                )
                  return;
                inviteMut.mutate({ email: normalized, role });
              }}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="inv-email">E-mail</Label>
                <Input
                  id="inv-email"
                  className="h-11"
                  type="email"
                  required
                  value={email}
                  maxLength={255}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pessoa@escritorio.com.br"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="inv-role">Papel</Label>
                <Select value={role} onValueChange={(v) => setRole(v as OrgRole)}>
                  <SelectTrigger id="inv-role" className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {assignable.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ORG_ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="submit"
                className="h-11"
                disabled={!email.trim() || inviteMut.isPending}
              >
                {inviteMut.isPending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="mr-1 h-4 w-4" />
                )}
                Gerar convite
              </Button>
            </form>
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer">Permissões de {ORG_ROLE_LABELS[role]}</summary>
              <p className="mt-2">
                {ORG_ROLE_DEFAULT_PERMISSIONS[role]
                  .map((p) => ORG_PERMISSION_LABELS[p])
                  .join(" · ")}
              </p>
            </details>
            {role === "lawyer" && (
              <p className="text-xs text-muted-foreground">
                Após o aceite, abra “Casos” no nome do advogado para liberar os processos da equipe.
              </p>
            )}
            {share && (
              <div role="status" className="rounded-lg border bg-muted/50 p-4">
                <p className="mb-2 break-all text-sm font-medium">Link para {share.email}</p>
                <div className="flex flex-wrap gap-2">
                  <Input
                    aria-label="Link do convite"
                    className="min-w-0 flex-1"
                    readOnly
                    value={share.url}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(share.url);
                        toast.success("Link copiado.");
                      } catch {
                        toast.info("Selecione o campo e copie o link manualmente.");
                      }
                    }}
                  >
                    Copiar link
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {canInvite && (data?.invitations.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Convites pendentes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {data!.invitations.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-ui font-medium">{i.email}</p>
                    <p className="text-sm text-muted-foreground">
                      {i.role_label} ·{" "}
                      {Date.parse(i.expires_at) <= Date.now() ? "expirou em " : "expira em "}
                      {new Date(i.expires_at).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  {assignable.includes(i.role) && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={inviteMut.isPending || revokeMut.isPending}
                        onClick={() => {
                          if (
                            confirm("Invalidar o link anterior e gerar outro para " + i.email + "?")
                          )
                            inviteMut.mutate({ email: i.email, role: i.role });
                        }}
                      >
                        Gerar novo link
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() => {
                          if (confirm("Revogar o convite de " + i.email + "?"))
                            revokeMut.mutate(i.id);
                        }}
                        disabled={revokeMut.isPending}
                      >
                        Revogar
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Users className="size-5" /> Integrantes
          </CardTitle>
          <Input
            type="search"
            aria-label="Buscar na equipe"
            placeholder="Buscar por nome ou função"
            className="sm:max-w-72"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-ui text-muted-foreground">Carregando equipe…</p>
          ) : members.length === 0 ? (
            <p className="text-ui text-muted-foreground">Nenhum integrante encontrado.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {members.map((m) => {
                const editable = canManage && !m.is_me && assignable.includes(m.role);
                return (
                  <li key={m.user_id} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div
                        aria-hidden
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold"
                      >
                        {m.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((word) => word[0])
                          .join("")
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-ui font-semibold">
                          {m.name}
                          {m.is_me && (
                            <Badge variant="secondary" className="ml-2">
                              você
                            </Badge>
                          )}
                        </p>
                        {m.overrides.length > 0 && (
                          <p className="text-xs text-muted-foreground">Permissões personalizadas</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 max-sm:w-full">
                        {editable ? (
                          <Select
                            value={m.role}
                            disabled={roleMut.isPending}
                            onValueChange={(v) => {
                              if (
                                v === "owner" &&
                                !confirm("Conceder poderes de titular a " + m.name + "?")
                              )
                                return;
                              roleMut.mutate({ user_id: m.user_id, role: v as OrgRole });
                            }}
                          >
                            <SelectTrigger aria-label={"Função de " + m.name} className="h-9 w-48">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {assignable.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {ORG_ROLE_LABELS[r]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge variant="outline">{m.role_label}</Badge>
                        )}
                        {editable && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Remover acesso de ${m.name}`}
                            onClick={() => {
                              if (confirm(`Remover o acesso de ${m.name}?`)) {
                                removeMut.mutate(m.user_id);
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {(editable ||
                      (canManagePermissions && !m.is_me && assignable.includes(m.role))) && (
                      <div className="flex flex-wrap items-center gap-2 sm:pl-12">
                        {editable &&
                          hasOrgPermission("cases.manage_all") &&
                          (m.permissions.includes("cases.view_all") ||
                          m.permissions.includes("cases.manage_all") ? (
                            <p className="text-sm text-muted-foreground">
                              Acesso geral definido pelas permissões do escritório.
                            </p>
                          ) : (
                            <CaseAccess office={data!.organization_id} user_id={m.user_id} />
                          ))}
                        {canManagePermissions && !m.is_me && assignable.includes(m.role) && (
                          <MemberPermissions
                            userId={m.user_id}
                            role={m.role}
                            overrides={m.overrides}
                            isOwnerActor={isOwner}
                            onChanged={refresh}
                          />
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MemberPermissions({
  userId,
  role,
  overrides,
  isOwnerActor,
  onChanged,
}: {
  userId: string;
  role: OrgRole;
  overrides: Array<{ permission: OrgPermission; granted: boolean }>;
  isOwnerActor: boolean;
  onChanged: () => void;
}) {
  const setFn = useServerFn(setOrgMemberPermission);
  const [open, setOpen] = useState(false);
  const overrideMap = new Map(overrides.map((o) => [o.permission, o.granted] as const));
  const defaults = new Set(ORG_ROLE_DEFAULT_PERMISSIONS[role]);

  const mut = useMutation({
    mutationFn: (v: { permission: OrgPermission; granted: boolean | null }) =>
      setFn({ data: { user_id: userId, ...v } }),
    onSuccess: () => {
      toast.success("Permissão atualizada");
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao atualizar permissão"),
  });

  return (
    <Collapsible className="data-[state=open]:basis-full" open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm">
          <ShieldCheck className="mr-1 h-4 w-4" />
          {open ? "Ocultar permissões" : "Permissões"}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 space-y-4 rounded-md border bg-muted/30 p-3">
        {ORG_PERMISSION_GROUPS.map((group) => (
          <div key={group.id} className="space-y-2">
            <p className="text-sm font-semibold">{group.label}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {group.permissions.map((p) => {
                const override = overrideMap.get(p);
                const effective = override ?? defaults.has(p);
                const ownerOnly = OWNER_ONLY_GRANTABLE.includes(p);
                const disabled = mut.isPending || (ownerOnly && !isOwnerActor);
                return (
                  <label
                    key={p}
                    className="flex cursor-pointer items-start gap-2 text-sm"
                    title={
                      ownerOnly && !isOwnerActor
                        ? "Somente o titular concede permissões de cobrança e contratação."
                        : undefined
                    }
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={effective}
                      disabled={disabled}
                      onCheckedChange={(v) => {
                        const next = Boolean(v);
                        mut.mutate({
                          permission: p,
                          granted: next === defaults.has(p) ? null : next,
                        });
                      }}
                    />
                    <span className="flex-1">
                      {ORG_PERMISSION_LABELS[p]}
                      {override !== undefined && (
                        <span className="ml-1 text-muted-foreground">
                          ({override ? "concedida" : "revogada"} manualmente)
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function CaseAccess({ office, user_id }: { office: string; user_id: string }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const list = useServerFn(memberCases);
  const save = useServerFn(changeMemberCase);
  const cases = useQuery({
    queryKey: ["member-cases", office, user_id],
    enabled: open,
    queryFn: () => list({ data: { office, user_id } }),
  });
  const change = useMutation({
    mutationFn: (v: { case_id: string; level: "none" | "viewer" | "editor" }) =>
      save({ data: { office, user_id, ...v } }),
    onSuccess: () => toast.success("Acesso ao caso atualizado."),
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => cases.refetch(),
  });
  const rows = cases.data?.filter((c) =>
    (c.title + " " + (c.number ?? "")).toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <Collapsible className="data-[state=open]:basis-full" open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm">
          <FolderKanban className="size-4" />
          Casos
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 space-y-2">
        <Input
          type="search"
          placeholder="Buscar caso ou número"
          aria-label="Buscar caso ou número"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        {cases.isLoading
          ? "Consultando casos…"
          : cases.isError
            ? "Não foi possível consultar os casos."
            : rows?.length
              ? rows.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"
                  >
                    <span className="min-w-0 break-words">
                      {c.title} {c.number}
                    </span>
                    {c.author ? (
                      "Autor do caso"
                    ) : c.level === "manager" ? (
                      "Gestor"
                    ) : (
                      <select
                        aria-label={"Acesso a " + c.title}
                        className="rounded-md border bg-card px-3 py-2"
                        disabled={change.isPending}
                        value={c.level}
                        onChange={(e) =>
                          change.mutate({
                            case_id: c.id,
                            level: e.target.value as "none" | "viewer" | "editor",
                          })
                        }
                      >
                        <option value="none">Sem acesso</option>
                        <option value="viewer">Leitura</option>
                        <option value="editor">Edição</option>
                      </select>
                    )}
                  </div>
                ))
              : "Nenhum caso encontrado."}
      </CollapsibleContent>
    </Collapsible>
  );
}
