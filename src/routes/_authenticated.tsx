import { createFileRoute, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AiBudgetBanner } from "@/components/layout/ai-budget-banner";
import { useProfile } from "@/hooks/use-profile";
import { useAccess } from "@/hooks/use-access";
import { routeRuleFor } from "@/lib/route-permissions";
import { AccessDenied } from "@/components/access-denied";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!isLoading && !user) {
      const loc = window.location;
      const from = `${loc.pathname}${loc.search}${loc.hash}`;
      navigate({
        to: "/entrar",
        replace: true,
        search: from && from !== "/" ? { redirect: from } : undefined,
      });
    }
  }, [isLoading, user, navigate]);


  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return <Gate path={pathname} />;
}

function Gate({ path }: { path: string }) {
  const { data: profile, isLoading, isError, refetch } = useProfile();
  const access = useAccess();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const isOnboarding = path.startsWith("/boas-vindas");

  useEffect(() => {
    if (isLoading || !profile) return;
    if (!profile.onboarding_completed && !isOnboarding) {
      navigate({ to: "/boas-vindas", replace: true });
    }
  }, [profile, isLoading, isOnboarding, navigate]);

  if (isError || access.isError || (!isLoading && !profile)) {
    return <main className="grid min-h-screen place-items-center p-5">
      <div role="alert" className="max-w-md space-y-4 rounded-xl border bg-card p-6">
        <h1 className="text-section-title">Não foi possível carregar seu acesso</h1>
        <p className="text-sm text-muted-foreground">A consulta do perfil ou do escritório falhou. Tente novamente ou entre com outra conta.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => { void refetch(); void access.refetch(); }}>Tentar novamente</Button>
          <Button variant="outline" onClick={async () => { await signOut(); window.location.replace("/entrar"); }}>Trocar conta</Button>
        </div>
      </div>
    </main>;
  }

  if (isLoading || access.isLoading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!access.organization && !access.isPlatformUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm">
          <h1 className="font-heading text-xl font-semibold text-foreground">Acesso não autorizado</h1>
          <p className="mt-3 text-base text-muted-foreground">
            Esta conta não possui um convite aceito para usar o JurisMind.
          </p>
          <Button
            className="mt-6"
            onClick={async () => {
              await signOut();
              navigate({ to: "/entrar", replace: true });
            }}
          >
            Voltar para entrar
          </Button>
        </div>
      </div>
    );
  }

  // Onboarding ainda pendente → tela limpa, sem o shell.
  if (!profile.onboarding_completed) {
    return (
      <div className="min-h-screen bg-background">
        <div className="mx-auto max-w-5xl px-4 md:px-6 lg:px-8 py-8">
          {isOnboarding ? <Outlet /> : <Loader2 className="mx-auto size-6 animate-spin" />}
        </div>
      </div>
    );
  }

  // Onboarding já concluído mas o usuário voltou para editar perfil → mantemos o shell.
  return (
    <DashboardShell>
      <AiBudgetBanner />
      <GatedOutlet path={path} />
    </DashboardShell>
  );
}

function GatedOutlet({ path }: { path: string }) {
  const rule = routeRuleFor(path);
  const { hasOrgPermission, hasPlatformRole, isLoading } = useAccess();
  if (!rule) return <Outlet key={path} />;
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const allowed =
    "platformRole" in rule
      ? hasPlatformRole(rule.platformRole)
      : hasOrgPermission(rule.permission);
  if (!allowed) {
    const requires = "platformRole" in rule ? rule.platformRole : rule.permission;
    return <AccessDenied requires={requires} attemptedPath={path} />;
  }
  return <Outlet key={path} />;
}
