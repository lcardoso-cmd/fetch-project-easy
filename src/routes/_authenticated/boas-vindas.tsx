import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { useAccess } from "@/hooks/use-access";
import { useAuth } from "@/hooks/use-auth";
import { Building2, Loader2, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { completeOnboarding } from "@/lib/profile.functions";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/_authenticated/boas-vindas")({
  component: OnboardingPage,
});

function OnboardingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const completeFn = useServerFn(completeOnboarding);
  const { data: profile, isLoading } = useProfile();

  const { organization, roleLabel } = useAccess();
  const { user } = useAuth();
  const [editedName, setEditedName] = useState<string | null>(null);
  const registered = user?.user_metadata?.full_name;
  const fullName =
    editedName ?? (profile?.full_name || (typeof registered === "string" ? registered : ""));

  // Se já completou o onboarding, redireciona pro painel.
  useEffect(() => {
    if (profile?.onboarding_completed) {
      navigate({ to: "/painel", replace: true });
    }
  }, [profile?.onboarding_completed, navigate]);

  const mut = useMutation({
    mutationFn: () =>
      completeFn({
        data: { full_name: fullName.trim() || null },
      }),
    onSuccess: (updated) => {
      toast.success("Perfil configurado");
      qc.setQueryData(["profile", user?.id], updated);
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao salvar"),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-6 py-8 sm:py-16">
      <header className="space-y-2">
        <h1 className="text-page-title text-[var(--ink)] [overflow-wrap:anywhere]">Seu primeiro acesso</h1>
        <p className="text-sm text-muted-foreground">
          Confira os dados que identificam você na equipe.
        </p>
      </header>
      <Card>
        <CardContent className="pt-5">
          <section className="mb-5 flex items-center gap-4 border-b pb-5">
            <Building2 className="size-6 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <h2 className="break-words text-lg">{organization?.name ?? "Administração B2B"}</h2>
              {roleLabel && <p className="text-sm text-muted-foreground">{roleLabel}</p>}
              <p className="break-all text-sm text-muted-foreground">{user?.email}</p>
            </div>
          </section>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!mut.isPending) mut.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="full_name">Nome profissional</Label>
              <Input
                id="full_name"
                autoComplete="name"
                value={fullName}
                maxLength={160}
                onChange={(e) => setEditedName(e.target.value)}
                placeholder="Nome que aparecerá para a equipe"
              />
            </div>
            <Button type="submit" disabled={mut.isPending} className="w-full">
              Abrir painel
              {mut.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ArrowRight className="size-4" />
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
