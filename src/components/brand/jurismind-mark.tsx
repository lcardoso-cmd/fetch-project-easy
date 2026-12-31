import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { z } from "zod";

const BRAND = "/brand/jm13/jurismind-ai";

/** Identificadores públicos mantidos para os consumidores do componente. */
export const JURISMIND_VARIANTS = [
  "sidebar",
  "square-navy",
  "square-white",
  "glyph-navy",
  "glyph-white",
] as const;

export type JurisMindVariant = (typeof JURISMIND_VARIANTS)[number];

/**
 * Named lookup for every `JurisMindVariant` literal. Prefer this over passing
 * raw strings so misspellings become type errors and future renames propagate.
 *
 * @example
 * <JurisMindMark variant={JURISMIND_VARIANT.squareNavy} size={32} />
 */
export const JURISMIND_VARIANT = {
  sidebar: "sidebar",
  squareNavy: "square-navy",
  squareWhite: "square-white",
  glyphNavy: "glyph-navy",
  glyphWhite: "glyph-white",
} as const satisfies Record<string, JurisMindVariant>;

/** Fallback variant used when a caller passes `null`, `undefined` or unknown. */
export const DEFAULT_JURISMIND_VARIANT: JurisMindVariant = "sidebar";

export function isJurisMindVariant(value: unknown): value is JurisMindVariant {
  return (
    typeof value === "string" &&
    (JURISMIND_VARIANTS as readonly string[]).includes(value)
  );
}

/** Zod schema para validar `variant` recebido de fontes externas. */
export const jurisMindVariantSchema = z.enum(JURISMIND_VARIANTS);

export class InvalidJurisMindVariantError extends Error {
  readonly received: unknown;
  constructor(received: unknown, source?: string) {
    super(
      `[JurisMindVariant] valor inválido${source ? ` em "${source}"` : ""}: ${JSON.stringify(
        received,
      )}. Esperado um de: ${JURISMIND_VARIANTS.join(", ")}.`,
    );
    this.name = "InvalidJurisMindVariantError";
    this.received = received;
  }
}

/** Estrito: retorna o valor tipado ou lança `InvalidJurisMindVariantError`. */
export function parseJurisMindVariant(
  value: unknown,
  source?: string,
): JurisMindVariant {
  if (isJurisMindVariant(value)) return value;
  throw new InvalidJurisMindVariantError(value, source);
}

/**
 * Permissivo: valida e devolve o valor tipado; se inválido, loga um `warn`
 * e cai no `fallback` — nunca lança. Espelha `coerceJurisMindContext`.
 */
export function coerceJurisMindVariant(
  value: unknown,
  options?: { fallback?: JurisMindVariant; source?: string; silent?: boolean },
): JurisMindVariant {
  if (isJurisMindVariant(value)) return value;
  const fallback = options?.fallback ?? DEFAULT_JURISMIND_VARIANT;
  if (!options?.silent && typeof console !== "undefined") {
    console.warn(
      `[JurisMindVariant] valor inválido${options?.source ? ` em "${options.source}"` : ""}: ${JSON.stringify(
        value,
      )}. Usando fallback "${fallback}".`,
    );
  }
  return fallback;
}

export function assertJurisMindVariant(
  value: unknown,
  source?: string,
): asserts value is JurisMindVariant {
  if (!isJurisMindVariant(value)) {
    throw new InvalidJurisMindVariantError(value, source);
  }
}

/**
 * Semantic contexts where the mark is rendered. Prefer passing `context`
 * instead of hand-picking a `variant`, so the layout stays consistent if
 * the design token for a context changes.
 *
 * Single source of truth — the union type, the runtime list and the
 * variant mapping are all derived from `JURISMIND_CONTEXTS`, so TypeScript
 * autocompletion, exhaustiveness checks and iteration stay in sync.
 */
export const JURISMIND_CONTEXTS = [
  "sidebar",
  "header",
  "landing",
  "auth",
  "chat",
  "chip-dark",
  "inline",
  "inline-light",
  "inline-dark",
] as const;

export type JurisMindContext = (typeof JURISMIND_CONTEXTS)[number];

/**
 * Named lookup for every `JurisMindContext` literal. Prefer this over passing
 * raw strings so misspellings become type errors and future renames propagate.
 *
 * @example
 * <JurisMindMark context={JURISMIND_CONTEXT.header} size={32} />
 */
export const JURISMIND_CONTEXT = {
  sidebar: "sidebar",
  header: "header",
  landing: "landing",
  auth: "auth",
  chat: "chat",
  chipDark: "chip-dark",
  inline: "inline",
  inlineLight: "inline-light",
  inlineDark: "inline-dark",
} as const satisfies Record<string, JurisMindContext>;

export function isJurisMindContext(value: unknown): value is JurisMindContext {
  return (
    typeof value === "string" &&
    (JURISMIND_CONTEXTS as readonly string[]).includes(value)
  );
}

/**
 * Zod schema para validar `context` recebido de fontes externas
 * (query string, JSON de API, payloads de eventos, localStorage, etc.).
 * Use com `.parse()` quando quiser falhar alto ou `.safeParse()` para tratar.
 */
export const jurisMindContextSchema = z.enum(JURISMIND_CONTEXTS);

export class InvalidJurisMindContextError extends Error {
  readonly received: unknown;
  constructor(received: unknown, source?: string) {
    super(
      `[JurisMindContext] valor inválido${source ? ` em "${source}"` : ""}: ${JSON.stringify(
        received,
      )}. Esperado um de: ${JURISMIND_CONTEXTS.join(", ")}.`,
    );
    this.name = "InvalidJurisMindContextError";
    this.received = received;
  }
}

/**
 * Estrito: retorna o valor tipado ou lança `InvalidJurisMindContextError`.
 * Use em fronteiras de sistema onde um contexto inválido é um bug real
 * (ex.: parse de payload interno confiável, migrations, testes).
 */
export function parseJurisMindContext(
  value: unknown,
  source?: string,
): JurisMindContext {
  if (isJurisMindContext(value)) return value;
  throw new InvalidJurisMindContextError(value, source);
}

/**
 * Permissivo: valida e devolve o valor tipado; se inválido, loga um `warn`
 * (com o `source` para rastreio) e cai no `fallback` — nunca lança.
 * Use em fronteiras não-confiáveis: URL search params, localStorage,
 * respostas de rede, props vindas de integrações externas.
 */
export function coerceJurisMindContext(
  value: unknown,
  options?: { fallback?: JurisMindContext; source?: string; silent?: boolean },
): JurisMindContext {
  if (isJurisMindContext(value)) return value;
  const fallback = options?.fallback ?? DEFAULT_JURISMIND_CONTEXT;
  if (!options?.silent && typeof console !== "undefined") {
    console.warn(
      `[JurisMindContext] valor inválido${options?.source ? ` em "${options.source}"` : ""}: ${JSON.stringify(
        value,
      )}. Usando fallback "${fallback}".`,
    );
  }
  return fallback;
}

/**
 * Asserção estilo `assert` — estreita o tipo in-place. Útil dentro de
 * funções que já validaram por outro caminho e querem reforçar o invariant.
 */
export function assertJurisMindContext(
  value: unknown,
  source?: string,
): asserts value is JurisMindContext {
  if (!isJurisMindContext(value)) {
    throw new InvalidJurisMindContextError(value, source);
  }
}

// Regra global de contraste do quadrado da marca:
//   • Fundo CLARO  → quadrado NAVY  (bg-brand-navy    + glyph-white)
//   • Fundo ESCURO → quadrado BRANCO (bg-brand-surface + glyph-navy)
// A cor do quadrado vem de tokens do tema (--color-brand-*), NUNCA hardcoded.
// Assets legado (`sidebar`, `square-navy`, `square-white`) permanecem apenas
// para overrides explícitos via `variant=`; o caminho de `context=` usa o
// composto CSS (wrapper com bg tokenizado + glyph transparente).
const CONTEXT_TO_VARIANT: Record<JurisMindContext, JurisMindVariant> = {
  sidebar: "square-white",
  header: "square-navy",
  landing: "square-navy",
  auth: "square-navy",
  chat: "square-navy",
  "chip-dark": "square-white",
  inline: "glyph-white",
  "inline-light": "glyph-navy",
  "inline-dark": "glyph-white",
};

/**
 * Fallback context used when a caller passes `null`, `undefined` or an
 * unknown value. `sidebar` is the safest default because its asset renders
 * legibly on both light and dark surfaces.
 */
export const DEFAULT_JURISMIND_CONTEXT: JurisMindContext = "sidebar";

export function variantForContext(
  context: JurisMindContext | null | undefined,
): JurisMindVariant {
  const safe = isJurisMindContext(context) ? context : DEFAULT_JURISMIND_CONTEXT;
  return CONTEXT_TO_VARIANT[safe];
}


// ---------------------------------------------------------------------------
// Telemetria de fallback — quando `JurisMindMark` recebe `context`/`variant`
// inválidos, registramos um warning (uma vez por valor, para não poluir o
// console) e emitimos `jurismind:mark-fallback` para que dashboards de
// analytics detectem regressões sem afetar a renderização.
// ---------------------------------------------------------------------------

export type JurisMindMarkFallbackReason =
  | "invalid-context"
  | "invalid-variant";

export interface JurisMindMarkFallbackEvent {
  reason: JurisMindMarkFallbackReason;
  /** Valor recebido (pode ser qualquer coisa — string errada, null, número...). */
  received: unknown;
  /** Valor efetivamente usado na renderização após o fallback. */
  usedContext: JurisMindContext;
  at: string;
}

export const JURISMIND_MARK_FALLBACK_EVENT = "jurismind:mark-fallback";

const warnedFallbacks = new Set<string>();

function reportMarkFallback(event: JurisMindMarkFallbackEvent) {
  const key = `${event.reason}:${
    typeof event.received === "string" ? event.received : JSON.stringify(event.received)
  }`;
  if (!warnedFallbacks.has(key)) {
    warnedFallbacks.add(key);
    if (typeof console !== "undefined") {
      console.warn(
        `[JurisMindMark] ${event.reason} — recebido ${JSON.stringify(
          event.received,
        )}; usando fallback "${event.usedContext}".`,
      );
    }
  }
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent<JurisMindMarkFallbackEvent>(JURISMIND_MARK_FALLBACK_EVENT, {
        detail: event,
      }),
    );
  } catch {
    /* noop — telemetria nunca pode quebrar a renderização. */
  }
}

/** Assine para consumir eventos de fallback (envio a analytics, Sentry, etc.). */
export function subscribeToJurisMindMarkFallback(
  handler: (event: JurisMindMarkFallbackEvent) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<JurisMindMarkFallbackEvent>).detail;
    if (detail) handler(detail);
  };
  window.addEventListener(JURISMIND_MARK_FALLBACK_EVENT, listener);
  return () =>
    window.removeEventListener(JURISMIND_MARK_FALLBACK_EVENT, listener);
}

/** Reset do cache de dedupe — usado apenas em testes. */
export function __resetJurisMindMarkFallbackCache() {
  warnedFallbacks.clear();
}


/**
 * Shared rounding token for square brand marks. Keep in sync with `IconBox`
 * so that mark + icon backgrounds visually match at the same size.
 */
export const JURISMIND_ROUND_CLASS = "rounded-[22%]";

const INTERACTIVE_CLASS =
  "transition-transform duration-150 ease-out will-change-transform hover:scale-[1.04] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** Assinatura vetorial completa, sem recompor o nome com a fonte da interface. */
export function JurisMindLogo({ height = 36, className, interactive }: {
  height?: number;
  className?: string;
  interactive?: boolean;
}) {
  const { resolved } = useTheme();
  const tone = resolved === "dark" ? "escuro" : "claro";
  return (
    <img
      src={BRAND + "-logo-" + tone + ".svg"}
      alt="JurisMind AI"
      width={Math.round(height * 4.09)}
      height={height}
      draggable={false}
      className={cn("block h-auto min-w-0 max-w-full select-none object-contain", interactive && INTERACTIVE_CLASS, className)}
    />
  );
}

export function JurisMindIcons() {
  const { resolved } = useTheme();
  const dark = resolved === "dark";
  const icon = BRAND + (dark ? "-icone-escuro" : "-icone");
  const png = dark ? icon : icon + "-claro";
  return (
    <>
      <link rel="icon" type="image/png" sizes="32x32" href={png + "-32.png"} />
      <link rel="icon" type="image/png" sizes="48x48" href={png + "-48.png"} />
      <link rel="icon" type="image/svg+xml" sizes="any" href={icon + ".svg"} />
      <link rel="apple-touch-icon" sizes="180x180" href={png + "-180.png"} />
      <link rel="manifest" href={dark ? "/brand/jm13/escuro.webmanifest" : "/brand/jm13/claro.webmanifest"} />
    </>
  );
}

export function JurisMindMark({
  className,
  size = 20,
  variant,
  context,
  interactive = false,
}: {
  className?: string;
  size?: number;
  /** Explicit variant. Prefer `context` unless you need a specific asset. */
  variant?: JurisMindVariant | null;
  /** Semantic layout context; resolves to the correct variant automatically. */
  context?: JurisMindContext | null;
  /** Mantido por compatibilidade. Os cantos já fazem parte do desenho aprovado. */
  rounded?: boolean;
  /**
   * Adds hover/active/focus affordances (subtle scale + opacity + ring).
   * Enable when the mark sits inside a clickable link/button so the whole
   * app shares the same interaction feel across desktop and mobile.
   */
  interactive?: boolean;
}) {
  const explicitVariant = isJurisMindVariant(variant) ? variant : null;

  // Consumidor tentou passar `variant`, mas não é um dos aceitos → telemetria.
  if (variant != null && !explicitVariant) {
    const fallbackCtx = isJurisMindContext(context)
      ? context
      : DEFAULT_JURISMIND_CONTEXT;
    reportMarkFallback({
      reason: "invalid-variant",
      received: variant,
      usedContext: fallbackCtx,
      at: new Date().toISOString(),
    });
  }

  const contextIsValid = isJurisMindContext(context);
  const safeContext: JurisMindContext = contextIsValid
    ? (context as JurisMindContext)
    : DEFAULT_JURISMIND_CONTEXT;

  // Consumidor passou `context`, mas fora da união → telemetria.
  if (!explicitVariant && context != null && !contextIsValid) {
    reportMarkFallback({
      reason: "invalid-context",
      received: context,
      usedContext: safeContext,
      at: new Date().toISOString(),
    });
  }

  const { resolved } = useTheme();
  const onDark = explicitVariant
    ? explicitVariant === "square-white" || explicitVariant === "glyph-white" || explicitVariant === "sidebar"
    : safeContext === "inline-dark" || safeContext === "chip-dark" ||
      (safeContext !== "inline-light" && resolved === "dark");
  return (
    <img
      src={BRAND + (onDark ? "-icone-escuro.svg" : "-icone.svg")}
      alt="JurisMind AI"
      width={size}
      height={size}
      draggable={false}
      className={cn("block shrink-0 select-none object-contain", interactive && INTERACTIVE_CLASS, className)}
      style={{ width: size, height: size }}
    />
  );
}
