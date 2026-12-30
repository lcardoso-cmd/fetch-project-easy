import { useAccess } from "@/hooks/use-access";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { getCases, deleteCase } from "@/lib/cases.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Plus, Search, Trash2, Upload, Scale, Loader2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/assistencias/")({
  component: CasesPage,
});

function CasesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const getCasesFn = useServerFn(getCases);
  const deleteCaseFn = useServerFn(deleteCase);
  const {
    data: cases = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["cases"],
    queryFn: () => getCasesFn(),
  });

  const { hasOrgPermission } = useAccess();
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("all");
  const normalize = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const query = normalize(term);
  const filtered = cases.filter(
    (item) =>
      (status === "all" || item.status === status) &&
      normalize([item.title, item.case_number, item.client_name].join(" ")).includes(query),
  );
  const canCreate = hasOrgPermission("cases.create");

  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteCaseFn({ data: { id: pendingDelete.id } });
      await queryClient.invalidateQueries({ queryKey: ["cases"] });
      toast.success("Caso excluído", { description: pendingDelete.title });
      setPendingDelete(null);
    } catch {
      toast.error("Não foi possível excluir o caso. Tente novamente.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Casos"
        subtitle={
          isLoading || isError
            ? undefined
            : `${filtered.length} de ${cases.length} ${cases.length === 1 ? "caso" : "casos"}`
        }
        actions={
          canCreate && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate({ to: "/assistencias/lote" })}
              >
                <Upload className="mr-2 h-4 w-4" />
                Em lote
              </Button>
              <Button size="sm" onClick={() => navigate({ to: "/assistencias/nova" })}>
                <Plus className="mr-2 h-4 w-4" />
                Novo caso
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
          <Input
            type="search"
            className="pl-9"
            aria-label="Buscar por caso, cliente ou número"
            placeholder="Caso, cliente ou número"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
        <select
          className="h-11 rounded-[5px] border border-input bg-card px-2"
          aria-label="Situação do caso"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">Todos</option>
          <option value="active">Ativos</option>
          <option value="closed">Encerrados</option>
          <option value="archived">Arquivados</option>
        </select>
      </div>
      {isError ? (
        <div role="alert">
          Não foi possível carregar os casos.{" "}
          <Button variant="link" onClick={() => void refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando...</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Scale}
          title={cases.length ? "Nenhum caso corresponde aos filtros" : "Nenhum caso cadastrado"}
          action={
            cases.length ? (
              <Button
                variant="link"
                onClick={() => {
                  setTerm("");
                  setStatus("all");
                }}
              >
                Limpar filtros
              </Button>
            ) : canCreate ? (
              <Button size="sm" onClick={() => navigate({ to: "/assistencias/nova" })}>
                Criar primeiro caso
              </Button>
            ) : null
          }
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {filtered.map((caseItem) => {
            return (
              <li key={caseItem.id} className="group flex items-center gap-3 py-3">
                <Scale className="h-4 w-4 text-muted-foreground shrink-0" strokeWidth={1.5} />
                <div className="min-w-0 flex-1">
                  <Link
                    to="/assistencias/$caseId"
                    params={{ caseId: caseItem.id }}
                    className="jm-record-link block hover:underline"
                  >
                    {caseItem.title}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
                    {caseItem.case_number && (
                      <span className="break-all tabular-nums">{caseItem.case_number}</span>
                    )}
                    {caseItem.status !== "active" && (
                      <span>
                        {caseItem.status === "archived"
                          ? "Arquivado"
                          : caseItem.status === "closed"
                            ? "Encerrado"
                            : caseItem.status}
                      </span>
                    )}
                    {caseItem.client_name && (
                      <span className="truncate">Cliente: {caseItem.client_name}</span>
                    )}
                  </div>
                </div>
                {hasOrgPermission("cases.delete") && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 text-muted-foreground hover:text-destructive"
                    onClick={() => setPendingDelete({ id: caseItem.id, title: caseItem.title })}
                    aria-label={`Excluir caso ${caseItem.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este caso?</AlertDialogTitle>
            <AlertDialogDescription>
              O caso <span className="font-medium text-foreground">{pendingDelete?.title}</span>{" "}
              será removido junto com seus documentos, prazos e conversas. Essa ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Excluir caso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
