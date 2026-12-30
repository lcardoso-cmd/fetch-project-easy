import { useId, useState, type ReactNode } from "react";
import { SlidersHorizontal, ChevronDown } from "lucide-react";

export function FilterBar({
  children,
  active,
  clear,
  title = "Filtros",
}: {
  children: ReactNode;
  active: number;
  clear: () => void;
  title?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <section aria-label={title} className="border-y border-border">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          className="flex min-h-11 flex-1 items-center gap-2 text-[14px] font-medium sm:hidden"
          onClick={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal className="size-4" />
          {title}
          {active ? ` (${active})` : ""}
          <ChevronDown className={expanded ? "size-4 rotate-180" : "size-4"} />
        </button>
        {active > 0 && (
          <button
            type="button"
            className="ml-auto min-h-11 text-[13px] font-medium text-[var(--jm-action)] hover:underline"
            onClick={clear}
          >
            Limpar filtros
          </button>
        )}
      </div>
      <div id={id} className={expanded ? "pb-4 sm:py-4" : "hidden sm:block sm:py-4"}>
        {children}
      </div>
    </section>
  );
}
