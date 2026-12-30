import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ChatPanel } from "@/components/chat/chat-panel";
import { Button } from "@/components/ui/button";
import { getCases } from "@/lib/cases.functions";
import { listDocuments } from "@/lib/documents.functions";
import { isDocUsable, isReading } from "@/lib/documents/usable";

export const Route = createFileRoute("/_authenticated/assistente")({ component: ChatPage });

function ChatPage() {
  const [selection, setSelection] = useState("");
  const get = useServerFn(getCases);
  const list = useServerFn(listDocuments);
  const cases = useQuery({ queryKey: ["cases"], queryFn: () => get() });
  const choices = cases.data ?? [];
  const caseId =
    choices.find((c) => c.id === selection)?.id ??
    (!selection && choices.length === 1 ? choices[0].id : "");
  const docs = useQuery({
    queryKey: ["documents", caseId],
    queryFn: () => list({ data: { case_id: caseId } }),
    enabled: Boolean(caseId),
    refetchInterval: (q) =>
      q.state.data?.some((d) => isReading(d.processing_status)) ? 15_000 : false,
  });

  return (
    <div className="jm-assistant mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-page-title text-[var(--ink)]">JurisMind AI</h1>
        {!!choices.length && (
          <select
            className="h-11 min-w-0 w-full rounded-md border border-input bg-card px-3 md:w-1/2"
            aria-label="Caso para consulta"
            value={caseId}
            onChange={(e) => setSelection(e.target.value)}
          >
            <option value="" disabled>
              Escolha o caso para consultar
            </option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
                {c.case_number ? " · " + c.case_number : ""}
              </option>
            ))}
          </select>
        )}
      </div>
      {cases.isLoading || (caseId && docs.isLoading) ? (
        <p role="status">Carregando…</p>
      ) : cases.isError || (caseId && docs.isError) ? (
        <div role="alert">
          Não foi possível carregar os dados.{" "}
          <Button variant="link" onClick={() => void (cases.isError ? cases : docs).refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : caseId ? (
        <ChatPanel
          key={caseId}
          caseId={caseId}
          readyDocs={docs.data?.filter((d) => isDocUsable(d.processing_status)).length}
          pendingDocs={docs.data?.filter((d) => isReading(d.processing_status)).length}
        />
      ) : (
        <div className="rounded-md border bg-card p-6 text-sm">
          {choices.length ? (
            "Escolha um caso acima para consultar os documentos e as fontes da resposta."
          ) : (
            <>
              Você ainda não tem casos disponíveis.{" "}
              <Link className="underline" to="/assistencias">
                Abrir Casos
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
