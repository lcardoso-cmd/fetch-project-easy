import { createFileRoute } from "@tanstack/react-router";
import { ConversationCenter } from "@/components/chat/conversation-center";

export const Route = createFileRoute("/_authenticated/conversas")({
  head: () => ({
    meta: [
      { title: "Conversas internas | JurisMind AI" },
      {
        name: "description",
        content:
          "Canal geral, conversas por caso e mensagens diretas da equipe do escritório, com menções, anexos e tarefas.",
      },
      { property: "og:title", content: "Conversas internas | JurisMind AI" },
      {
        property: "og:description",
        content:
          "Comunicação interna do escritório integrada a casos, tarefas e notificações.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConversasPage,
});

function ConversasPage() {
  return (
    <div className="jm-team-page flex h-[calc(100dvh-10rem-env(safe-area-inset-bottom,0px))] min-h-80 flex-col gap-4 lg:h-[calc(100dvh-8rem)]">
      <div>
        <h1 className="text-page-title text-[var(--ink)] [overflow-wrap:anywhere]">
          Conversas
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Mensagens da equipe, dos casos e do escritório.
        </p>
      </div>
      <div className="min-h-0 flex-1">
        <ConversationCenter />
      </div>
    </div>
  );
}
