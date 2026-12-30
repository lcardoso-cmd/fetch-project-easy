import { useEffect, type RefObject } from "react";

/** O teclado do iOS pode reduzir apenas a área visível, sem mudar o 100dvh. */
export function useChatViewport(input: RefObject<HTMLTextAreaElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    let frame: HTMLElement | null = null;
    let editor: HTMLTextAreaElement | null = null;
    let raf = 0;
    let release = 0;
    const clear = () => {
      if (!frame) return;
      frame.removeAttribute("data-jm-keyboard");
      frame.style.removeProperty("--jm-visible-height");
      frame.style.removeProperty("--jm-visible-top");
    };
    const layout = () => {
      if (!frame || !editor) return;
      // Ler a geometria antes de mudar o layout. Ativar a posição fixa
      // sem altura, mesmo por uma medição, pode zerar a rolagem da conversa.
      const { height, offsetTop, scale } = viewport;
      // Nunca interferir no zoom manual. Android também pode redimensionar a janela.
      const compact = height < 520 && navigator.maxTouchPoints > 0;
      if (
        Math.abs(scale - 1) > 0.02 ||
        (!compact && window.innerHeight - height < 90)
      ) {
        clear();
        return;
      }
      frame.style.setProperty("--jm-visible-height", Math.floor(height) + "px");
      frame.style.setProperty("--jm-visible-top", Math.max(0, offsetTop) + "px");
      frame.dataset.jmKeyboard = height < 350 ? "small" : "open";
      const main = editor.closest("main");
      if (main && main.scrollTop && editor.closest(".jm-case-chat,.jm-assistant,.jm-team-page")) {
        main.scrollTop = 0;
      }
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(layout);
    };
    const stop = () => {
      window.clearTimeout(release);
      cancelAnimationFrame(raf);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (!frame?.querySelector(".jm-composer textarea:focus")) clear();
      editor = null;
      frame = null;
    };
    const focus = (event: FocusEvent) => {
      if (!input.current || event.target !== input.current) return;
      window.clearTimeout(release);
      editor = input.current;
      frame = editor.closest(".jm-chat-sheet,.jm-shell,.jm-chat-dock");
      viewport.addEventListener("resize", schedule);
      viewport.addEventListener("scroll", schedule);
      window.addEventListener("resize", schedule);
      schedule();
    };
    const blur = (event: FocusEvent) => {
      // Não mover o botão entre o toque e o clique de envio.
      if (event.target === editor) release = window.setTimeout(stop, 220);
    };
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    return () => {
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      stop();
    };
  }, [input]);
}
