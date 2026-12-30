import { createFileRoute } from "@tanstack/react-router";
import { ChatPanel } from "@/components/chat/chat-panel";

export const Route = createFileRoute("/_authenticated/assistente")({
  component: ChatPage,
});

function ChatPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-page-title text-[var(--ink)] [overflow-wrap:anywhere]">JurisMind AI</h1>
        <p className="mt-1 text-muted-foreground">
          Consulta aos documentos disponíveis para o seu perfil.
        </p>
      </div>
      <ChatPanel />
    </div>
  );
}
