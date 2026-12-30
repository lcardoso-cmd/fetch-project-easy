import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject, type UIEvent } from "react";
import { flushSync } from "react-dom";

const compactQuery = "(width < 64rem)";

export function isCompactChat() {
  return typeof window !== "undefined" && window.matchMedia(compactQuery).matches;
}

// Ignorar pequenas oscilações e o efeito de rebote do iOS nas extremidades.
export function readingBars(previous: number, top: number, limit: number) {
  const y = Math.max(0, Math.min(top, limit));
  if (y <= 2 || y >= limit - 2) return { y, view: "read" } as const;
  if (Math.abs(y - previous) < 18) return null;
  return { y, view: y > previous && y > 56 ? "quiet" : "read" } as const;
}

export function useChatReading(editor: RefObject<HTMLTextAreaElement | null>, thread?: string | null) {
  const [view, setView] = useState<"read" | "quiet" | "write">("read");
  const previous = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia(compactQuery);
    const reset = () => {
      previous.current = 0;
      setView("read");
    };
    reset();
    media.addEventListener("change", reset);
    return () => media.removeEventListener("change", reset);
  }, [thread]);

  // O salto inicial e as novas respostas não são gestos de leitura.
  const positionAnswer = useCallback((pane: HTMLElement) => {
    const latest = pane.querySelector<HTMLElement>("[data-last-answer]");
    const inset = parseFloat(getComputedStyle(pane).scrollPaddingTop) || 0;
    pane.scrollTop = latest
      ? pane.scrollTop + latest.getBoundingClientRect().top - pane.getBoundingClientRect().top - inset
      : pane.scrollHeight;
    previous.current = pane.scrollTop;
  }, []);

  function write() {
    // No iOS, o foco deve ocorrer no próprio toque, antes de qualquer espera.
    flushSync(() => setView("write"));
    editor.current?.focus({ preventScroll: true });
  }
  function read() {
    if (!isCompactChat()) return;
    editor.current?.blur();
    setView("read");
  }
  function scroll(event: UIEvent<HTMLDivElement>) {
    if (view === "write" || !isCompactChat()) return;
    const el = event.currentTarget;
    const next = readingBars(previous.current, el.scrollTop, el.scrollHeight - el.clientHeight);
    if (!next) return;
    previous.current = next.y;
    setView(next.view);
  }
  function tap(event: MouseEvent<HTMLDivElement>) {
    if (!isCompactChat() || event.defaultPrevented || window.getSelection()?.toString()) return;
    if ((event.target as Element).closest("a,button,summary,input,textarea,select,audio,video,[role=button],[contenteditable]")) return;
    if (view === "write") read();
    else setView(view === "read" ? "quiet" : "read");
  }
  return { view, write, read, opener, positionAnswer, scroll, tap, show: () => setView("read") };
}
