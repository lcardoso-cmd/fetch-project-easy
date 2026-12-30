import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * Escala institucional: título de página 28px (text-page-title), subtítulo 16px
 * com largura de leitura confortável. Sem card ao redor; ações à direita.
 */
export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "jm-heading flex flex-wrap items-center justify-between gap-x-6 gap-y-3",
        className,
      )}
    >
      <div className="min-w-0 flex-[1_1_18rem]">
        <h1 className="text-page-title text-balance break-words text-foreground">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1.5 text-[14px] leading-relaxed prose-measure text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="jm-tools flex max-w-full flex-wrap items-center gap-2 [&>*]:min-w-0">
          {actions}
        </div>
      ) : null}
    </header>
  );
}

