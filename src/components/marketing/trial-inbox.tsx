import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { trialList, reviewTrial } from "@/lib/office-trial.functions";
import { useAuth } from "@/hooks/use-auth";

export function TrialInbox() {
  const { user } = useAuth();
  const list = useServerFn(trialList);
  const review = useServerFn(reviewTrial);
  const cache = useQueryClient();
  const [page, setPage] = useState(0);
  const [reviewed, setReviewed] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["office-trials", user?.id, reviewed, page],
    queryFn: () => list({ data: { reviewed, page } }),
    gcTime: 0,
    retry: false,
  });
  const change = useMutation({
    mutationFn: (id: string) => review({ data: { id, reviewed: !reviewed } }),
    onSuccess: () => {
      if (page && data?.rows.length === 1) setPage(page - 1);
      void cache.invalidateQueries({ queryKey: ["office-trials"] });
    },
  });
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Convites do JurisMind · {reviewed ? "Analisados" : "Pendentes"} ({data?.count ?? "…"})</h2>
        <Button size="sm" variant="outline" onClick={() => { setPage(0); setReviewed(!reviewed); }}>
          {reviewed ? "Ver pendentes" : "Ver analisados"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Pré-cadastros da página inicial. Marcar como analisado não envia o convite nem libera acesso.</p>
      {isLoading && <p>Carregando…</p>}
      {isError && <button onClick={() => void refetch()}>Falha na consulta. Tentar novamente</button>}
      {change.isError && <p role="alert">Não foi possível atualizar o pedido.</p>}
      {data?.rows.map(row => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <strong>{row.name}</strong> {row.office && " · " + row.office}
            <div><a className="underline" href={"mailto:" + row.email}>{row.email}</a> · {new Date(row.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</div>
          </div>
          <Button variant="outline" size="sm" disabled={change.isPending} onClick={() => change.mutate(row.id)}>
            {reviewed ? "Reabrir" : "Marcar como analisado"}
          </Button>
        </div>
      ))}
      {(page > 0 || (data?.count ?? 0) > 10) && <div className="flex gap-2">
        <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>Anterior</Button>
        <Button variant="outline" disabled={(page + 1) * 10 >= (data?.count ?? 0)} onClick={() => setPage(page + 1)}>Próxima</Button>
      </div>}
    </section>
  );
}
