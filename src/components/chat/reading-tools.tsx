import { Keyboard, KeyboardOff, Square } from "lucide-react";
import type { ReactNode } from "react";
import type { useChatReading } from "@/hooks/use-chat-reading";

type Reading = ReturnType<typeof useChatReading>;

export function ReadingTools({ reader, draft, busy, stop, children }: {
  reader: Reading;
  draft: boolean;
  busy: boolean;
  stop?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="jm-reading-tools hidden" onFocusCapture={reader.show}>
      {children}
      {busy && stop ? (
        <button type="button" className="jm-ask" onClick={stop}>
          <Square size={15} aria-hidden /> Parar geração
        </button>
      ) : (
        <button type="button" className="jm-ask" ref={reader.opener} onClick={reader.write}
          disabled={busy} aria-label={draft ? "Continuar rascunho" : "Abrir teclado para perguntar"}>
          <Keyboard size={20} aria-hidden /> {busy ? "Respondendo…" : draft ? "Rascunho" : "Perguntar"}
        </button>
      )}
    </div>
  );
}

export function HideKeyboard({ reader, disabled }: {reader: Reading; disabled?: boolean}) {
  return (
    <button type="button" aria-label="Recolher teclado" className="jm-hide-keyboard ml-auto hidden"
      disabled={disabled}
      onClick={() => {
        reader.read();
        requestAnimationFrame(() => reader.opener.current?.focus({preventScroll:true}));
      }}>
      <KeyboardOff size={19} aria-hidden />
    </button>
  );
}
