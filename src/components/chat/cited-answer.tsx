import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { SourceViewerDialog, citationSpotLabel, type CitationLike } from "./source-viewer-dialog";

// Vínculo local e restrito às fontes desta resposta. Não transforma [F...] em
// endereços externos nem insere HTML recebido do modelo.
export function CitedAnswer({
  text,
  citations = [],
}: {
  text: string;
  citations?: CitationLike[];
}) {
  const [active, setActive] = useState<CitationLike | null>(null);
  const map = useMemo(
    () => new Map(citations.filter((c) => c.ref).map((c) => [c.ref!.toUpperCase(), c])),
    [citations],
  );
  const linked = text.replace(/\[\s*(F\d{1,3})\s*\](?!\s*\()/gi, (raw: string, ref: string) => {
    const key = ref.toUpperCase();
    return map.has(key) ? "[" + key + "](#fonte-" + key + ")" : raw;
  });
  return (
    <>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const key = href?.match(/^#fonte-(F\d{1,3})$/)?.[1];
            const item = key && map.get(key);
            if (!item)
              return (
                <a href={href} target="_blank" rel="noreferrer noopener">
                  {children}
                </a>
              );
            const label = citationSpotLabel(item);
            return (
              <button
                type="button"
                className="jm-footnote"
                aria-label={`Abrir fonte ${key}, ${label}`}
                title={label}
                onClick={() => setActive(item)}
              >
                {key}
              </button>
            );
          },
          img: ({ alt }) => <span>{alt}</span>,
        }}
      >
        {linked}
      </ReactMarkdown>
      {active && (
        <SourceViewerDialog
          citation={active}
          onOpenChange={(open) => {
            if (!open) setActive(null);
          }}
        />
      )}
    </>
  );
}
