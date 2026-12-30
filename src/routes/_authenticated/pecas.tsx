import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { PieceGenerator } from "@/components/generators/piece-generator";

export const Route = createFileRoute("/_authenticated/pecas")({
  component: DrafterPage,
});

function DrafterPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Gerador de documentos"
        subtitle="Escolha o caso e o tipo de documento. A minuta usa os arquivos já processados."
      />
      <PieceGenerator />
    </div>
  );
}
