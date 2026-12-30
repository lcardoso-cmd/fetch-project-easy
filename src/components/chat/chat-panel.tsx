import { isCompactChat, useChatReading } from "@/hooks/use-chat-reading";
import { HideKeyboard, ReadingTools } from "./reading-tools";
import { useChatViewport } from "@/hooks/use-chat-viewport";
import { useState, useRef, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { askWithRag } from "@/lib/chat.functions";
import { CitedAnswer } from "./cited-answer";
import { Link } from "@tanstack/react-router";
import { createThread } from "@/lib/threads.functions";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Send, FileText, AlertCircle } from "lucide-react";
import { JurisMindMark, JURISMIND_CONTEXT } from "@/components/brand/jurismind-mark";
import { SourcesBlock } from "@/components/chat/sources-block";

interface Citation {
  ref?: string;
  chunk_id?: string;
  document_id: string;
  filename: string;
  snippet: string;
  location?: string | null;
  is_context?: boolean;
}


interface ToolStep {
  name: string;
  args_json: string;
  result_json: string;
}

interface Msg {
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  steps?: ToolStep[];
}

export function ChatPanel({
  caseId,
  pendingDocs = 0,
  readyDocs = 0,
}: {
  caseId: string;
  pendingDocs?: number;
  readyDocs?: number;
}) {
  const start = useServerFn(createThread);
  const [threadId,setThreadId] = useState<string|null>(null);
  const qc = useQueryClient();
  const askFn = useServerFn(askWithRag);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useChatViewport(promptRef);
  const reader = useChatReading(promptRef, caseId);
  const { positionAnswer } = reader;
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!messages.length) return;
    const pane = endRef.current?.parentElement;
    if (!pane) return;
    if (isCompactChat()) positionAnswer(pane);
    else pane.scrollTop = pane.scrollHeight;
  }, [messages, positionAnswer]);

  const send = async () => {
    const q = input.trim();
    if (!caseId || !q || busy) return;
    reader.read();
    setInput("");
    const next = [...messages, { role: "user" as const, content: q }];
    setMessages(next);
    setBusy(true);
    try {
      const thread=threadId ?? (await start({data:{case_id:caseId}})).id;
      setThreadId(thread);
      const res = await askFn({ data: { case_id: caseId, question: q, thread_id: thread } });
      void qc.invalidateQueries({queryKey:["ai-threads",caseId]});
      setMessages([
        ...next,
        { role: "assistant", content: res.answer, citations: res.citations, steps: res.steps },
      ]);
    } catch (e) {
      setInput(q);
      const msg = e instanceof Error ? e.message : String(e);
      setMessages([...next, { role: "assistant", content: `Erro: ${msg}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-reader={reader.view} className="jm-chat-panel flex h-[calc(100dvh-17rem-env(safe-area-inset-bottom,0px))] min-h-[16rem] flex-col rounded-md border bg-card lg:h-[calc(100dvh-14rem)]">
      {(pendingDocs > 0 || (caseId && readyDocs === 0 && pendingDocs === 0)) && (
        <div className="flex items-start gap-2 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {pendingDocs > 0
              ? `Leitura em andamento em ${pendingDocs} ${pendingDocs === 1 ? "documento" : "documentos"}. As respostas podem ficar incompletas.`
              : "Este caso ainda não tem documentos disponíveis para consulta. Confira a leitura na aba Documentos do caso."}
          </span>
        </div>
      )}
      <div className="jm-reader-stage">
      <div className="jm-transcript min-h-0 flex-1 overflow-y-auto p-4 space-y-4"
        tabIndex={0} role="region" aria-label="Mensagens da conversa" onScroll={reader.scroll}
        onClick={(e) => { if (messages.length) reader.tap(e); }}
        onKeyDown={(e) => { if (e.key === "Escape") reader.show(); }}>

        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-lg flex-col items-start justify-center gap-3 px-1 text-muted-foreground sm:px-6">
            <JurisMindMark size={36} context={JURISMIND_CONTEXT.chat} />
            <p className="text-xl font-semibold tracking-tight text-foreground">O que você precisa conferir?</p>
            <p className="text-sm">Escolha um exemplo para editar ou escreva sua pergunta.</p>
            <div className="w-full divide-y border-y">
              {["Quais datas constam no contrato?", "Onde o laudo menciona pagamentos?", "Quais documentos citam o aditivo?"].map(q=>
                <button key={q} type="button" className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left text-[14px] text-[var(--jm-action)] hover:underline" onClick={()=>{setInput(q);if(!isCompactChat())promptRef.current?.focus()}}>{q}<span aria-hidden>↗</span></button>
              )}
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <div
              key={i}
              data-last-answer={i === messages.length - 1 && m.role === "assistant" ? "" : undefined}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-lg px-4 py-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] ${
                  m.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : "jm-answer bg-muted text-foreground"
                }`}
              >
                {m.role==="assistant" ? <div className="prose prose-sm max-w-none whitespace-normal dark:prose-invert"><CitedAnswer text={m.content} citations={m.citations}/></div> : m.content}
                {m.citations && m.citations.length > 0 && (
                  <SourcesBlock citations={m.citations} answer={m.content} />
                )}
                {m.steps && m.steps.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-border/40 pt-2">
                    <p className="text-xs font-semibold opacity-70">Ações executadas:</p>
                    {m.steps.map((s, idx) => (
                      <div key={idx} className="text-xs opacity-80">
                        ⚡ <span className="font-mono">{s.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-lg bg-muted px-4 py-3">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <ReadingTools reader={reader} draft={!!input.trim()} busy={busy}>
        {threadId ? <Link to="/assistencias/$caseId/chat" params={{caseId}} search={{thread:threadId}} className="truncate text-sm font-medium text-primary">Ver conversa</Link> : <span className="truncate text-xs text-muted-foreground">{input.trim() ? input : "JurisMind AI"}</span>}
      </ReadingTools>
      </div>
      <div className="jm-reply-region shrink-0 border-t p-3">
        {threadId && <Link to="/assistencias/$caseId/chat" params={{caseId}} search={{thread:threadId}} className="mb-2 hidden text-sm text-primary lg:inline-block">Abrir conversa salva no caso</Link>}
        <HideKeyboard reader={reader} />
        <div className="jm-composer items-end gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            maxLength={8000} ref={promptRef} aria-label="Pergunta ao JurisMind" placeholder="Escreva sua pergunta"
            rows={2}
            className="resize-none"
            disabled={busy}
          />
          <Button onClick={send} disabled={busy || !input.trim()} size="icon" className="size-11" aria-label="Enviar mensagem">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
