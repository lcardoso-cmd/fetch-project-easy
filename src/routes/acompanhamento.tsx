import { JurisMindLogo } from "@/components/brand/jurismind-mark";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { readUpdate } from "@/lib/analysis/board.functions";
export const Route = createFileRoute("/acompanhamento")({
  component: PublicUpdate,
  head: () => ({
    meta: [
      { title: "Acompanhamento | JurisMind" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
});
function PublicUpdate() {
  const [result, set] = useState<{ message: string; at: number; until: number } | null>(null);
  const [status, statusSet] = useState("Verificando acesso…");
  useEffect(() => {
    let active = true;
    let generation=0;
    const load = () => {
      const attempt=++generation;
      const token = window.location.hash.slice(1);
      readUpdate({ data: { token } })
        .then((r) => {
          if(!active||attempt!==generation)return;
          if (r.until > Date.now()) set(r);
          else if (active) set(null);
        })
        .catch(() => {
          if (active && attempt===generation) {
            set(null);
            statusSet(
              "Acesso expirado, revogado ou inválido. Solicite uma atualização ao escritório.",
            );
          }
        });
    };
    load();
    const reset=()=>{set(null);statusSet("Verificando acesso…");load()};
    const hide=()=>{generation++;set(null)};
    const toggle=()=>document.hidden?hide():reset();
    window.addEventListener("hashchange",reset);
    window.addEventListener("pageshow",reset);
    window.addEventListener("pagehide",hide);
    document.addEventListener("visibilitychange",toggle);
    const timer = setInterval(()=>{if(!document.hidden)load()}, 15000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("hashchange",reset);
      window.removeEventListener("pageshow",reset);
      window.removeEventListener("pagehide",hide);
      document.removeEventListener("visibilitychange",toggle);
    };
  }, []);
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <div className="border-b pb-5 font-semibold"><JurisMindLogo /></div>
      <h1 className="mt-10 text-3xl">Atualização do escritório</h1>
      {result ? (
        <>
          <p className="my-5 text-sm text-muted-foreground">
            {new Date(result.at).toLocaleString("pt-BR")}
          </p>
          <article className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {result.message}
          </article>
          <p className="mt-10 border-t pt-5 text-sm text-muted-foreground">
            Acesso reservado até {new Date(result.until).toLocaleString("pt-BR")}. Não encaminhe
            este link.
          </p>
        </>
      ) : (
        <p className="mt-6">{status}</p>
      )}
    </main>
  );
}
