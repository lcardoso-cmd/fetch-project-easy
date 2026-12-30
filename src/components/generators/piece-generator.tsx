import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CitedAnswer } from "@/components/chat/cited-answer";
import { SourcesBlock } from "@/components/chat/sources-block";
import type { CitationLike } from "@/components/chat/source-viewer-dialog";
import { markdownToHtml } from "@/lib/markdown-to-html";
import { sanitizeProposalHtml } from "@/lib/sanitize-html";
import { downloadBlob } from "@/lib/download-artifact";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Scale, Loader2, Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { getCases } from "@/lib/cases.functions";
import { draftLegalPiece } from "@/lib/generators.functions";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

const PIECE_TYPES = [
  { value: "peticao-inicial", label: "Petição Inicial" },
  { value: "contestacao", label: "Contestação" },
  { value: "replica", label: "Réplica" },
  { value: "recurso-apelacao", label: "Recurso de Apelação" },
  { value: "agravo-instrumento", label: "Agravo de Instrumento" },
  { value: "memoriais", label: "Memoriais" },
  { value: "parecer", label: "Parecer Jurídico" },
  { value: "notificacao-extrajudicial", label: "Notificação Extrajudicial" },
  { value: "manifestacao-laudo", label: "Manifestação sobre Laudo Pericial" },
  { value: "impugnacao-laudo", label: "Impugnação ao Laudo Pericial" },
  { value: "quesitos-suplementares", label: "Quesitos Suplementares" },
  { value: "pedido-esclarecimentos", label: "Pedido de Esclarecimentos ao Perito" },
] as const;

type PieceType = (typeof PIECE_TYPES)[number]["value"];

/**
 * Gerador de peças jurídicas. Quando `fixedCaseId` é informado (workspace do
 * caso), o usuário não precisa selecionar o caso novamente.
 */
type PieceProps = { fixedCaseId?: string; fixedCaseTitle?: string; technical?: boolean };

export function PieceGenerator(props: PieceProps) {
  return <PieceForm key={props.fixedCaseId ?? "choose"} {...props} />;
}

function PieceForm({ fixedCaseId, fixedCaseTitle, technical }: PieceProps) {
  const list = useServerFn(getCases);
  const draft = useServerFn(draftLegalPiece);
  const {
    data: cases,
    isError,
    isLoading,
  } = useQuery({
    queryKey: ["cases"],
    queryFn: () => list(),
    enabled: !fixedCaseId,
  });

  const [selectedCaseId, setSelectedCaseId] = useState("");
  const caseId = fixedCaseId ?? selectedCaseId;
  const [pieceType, setPieceType] = useState<PieceType>("peticao-inicial");
  const [instructions, setInstructions] = useState("");
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState("");
  const [sources, setSources] = useState<CitationLike[]>([]);
  const [editing, setEditing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [caseTitle, setCaseTitle] = useState(fixedCaseTitle ?? "");

  const caseOptions = useMemo(() => cases ?? [], [cases]);

  const { dialog: unsavedDialog } = useUnsavedChangesGuard({
    when: loading || output.trim().length > 0 || instructions.trim().length > 0,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseId) {
      toast.error("Selecione um caso");
      return;
    }
    if (loading || editing || output) return;
    setLoading(true);
    try {
      const r = await draft({
        data: {
          case_id: caseId,
          piece_type: technical ? "parecer-tecnico" : pieceType,
          instructions,
        },
      });
      setOutput(r.content);
      setSources(r.citations ?? []);
      setCaseTitle(r.case_title);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao gerar");
    } finally {
      setLoading(false);
    }
  };

  const title = technical
    ? "Parecer Técnico"
    : PIECE_TYPES.find((p) => p.value === pieceType)!.label;
  const started = editing || Boolean(output);
  const locked = loading || started;
  const download = async (type: "pdf" | "docx" | "md") => {
    if (exporting || !output.trim()) return;
    const file =
      title + " - " + (caseTitle || "minuta").replace(/[^a-zA-ZÀ-ÿ0-9 _-]/g, "").slice(0, 90);
    if (type === "md") {
      const url = URL.createObjectURL(new Blob([output], { type: "text/markdown;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = file + ".md";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return;
    }
    setExporting(true);
    try {
      const html = sanitizeProposalHtml(markdownToHtml(output));
      await downloadBlob(
        type === "pdf" ? "/api/tools/pdf" : "/api/tools/petition",
        { titulo: title, html },
        file + "." + type,
      );
    } finally {
      setExporting(false);
    }
  };
  const clear = () => {
    if (
      output.trim() &&
      !window.confirm(
        "Descartar esta minuta e começar outra? Baixe o arquivo antes se quiser guardá-lo.",
      )
    )
      return;
    setOutput("");
    setSources([]);
    setEditing(false);
    setInstructions("");
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading flex items-center gap-2 text-base">
            <Scale className="h-4 w-4" /> Configuração
          </CardTitle>
          <CardDescription className="text-sm">
            O documento é redigido com base nos arquivos indexados do caso.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {!fixedCaseId && (
              <div className="space-y-1.5">
                <Label className="text-sm">Caso</Label>
                {isError && <p role="alert">Não foi possível consultar os casos.</p>}
                {!isError && !isLoading && caseOptions.length === 0 && (
                  <p>Crie um caso antes de redigir.</p>
                )}
                <Select disabled={locked} value={selectedCaseId} onValueChange={setSelectedCaseId}>
                  <SelectTrigger className="w-full min-w-0 max-w-full [&>span]:truncate">
                    <SelectValue placeholder="Selecione um caso" />
                  </SelectTrigger>
                  <SelectContent>
                    {caseOptions.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {!technical && (
              <div className="space-y-1.5">
                <Label className="text-sm">Tipo de documento</Label>
                <Select
                  disabled={locked}
                  value={pieceType}
                  onValueChange={(v) => setPieceType(v as PieceType)}
                >
                  <SelectTrigger className="w-full min-w-0 max-w-full [&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PIECE_TYPES.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-sm">Instruções específicas (opcional)</Label>
              <Textarea
                rows={5}
                disabled={locked}
                maxLength={3000}
                className="text-sm"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Ex.: enfatizar a tese de prescrição; citar os contratos anexados..."
              />
            </div>
            {started ? (
              <Button
                className="w-full"
                type="button"
                variant="outline"
                disabled={exporting}
                onClick={clear}
              >
                Nova minuta
              </Button>
            ) : (
              <>
                <Button type="submit" disabled={loading || !caseId} className="w-full">
                  {loading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Redigindo…
                    </>
                  ) : (
                    "Gerar com os autos"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading || !caseId}
                  className="w-full"
                  onClick={() => {
                    setCaseTitle(
                      fixedCaseTitle ?? caseOptions.find((c) => c.id === caseId)?.title ?? "",
                    );
                    setEditing(true);
                  }}
                >
                  Redigir manualmente
                </Button>
              </>
            )}
          </form>
        </CardContent>
      </Card>
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="font-heading text-xl">{title}</CardTitle>
          {started && (
            <CardDescription className="break-words">
              {caseTitle} · Revise e baixe a minuta antes de sair.
            </CardDescription>
          )}
          {started && (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                disabled={editing && !output.trim()}
                onClick={() => setEditing(!editing)}
              >
                {editing ? "Visualizar" : "Editar"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label="Copiar texto"
                disabled={!output.trim()}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(output);
                    toast.success("Texto copiado");
                  } catch {
                    toast.error("Não foi possível copiar o texto.");
                  }
                }}
              >
                <Copy className="size-4" />
              </Button>
              {(["md", "pdf", "docx"] as const).map((type) => (
                <Button
                  size="sm"
                  key={type}
                  variant={type === "docx" ? "default" : "outline"}
                  disabled={!output.trim() || exporting}
                  aria-label={"Baixar " + type.toUpperCase()}
                  onClick={() => void download(type)}
                >
                  <Download className="size-4" />
                  {type === "docx" ? "Word" : type.toUpperCase()}
                </Button>
              ))}
            </div>
          )}
        </CardHeader>
        <CardContent className="min-w-0 space-y-4">
          {loading ? (
            <p role="status" className="text-muted-foreground">
              Consultando os documentos do caso…
            </p>
          ) : editing ? (
            <Textarea
              className="min-h-[48dvh] w-full text-base leading-relaxed"
              aria-label="Texto da minuta"
              value={output}
              placeholder="Redija o documento. Use ## para títulos e **texto** para negrito."
              onChange={(e) => setOutput(e.target.value)}
            />
          ) : output ? (
            <div className="prose prose-sm dark:prose-invert max-w-none [overflow-wrap:anywhere] [&_table]:block [&_table]:overflow-auto">
              <CitedAnswer text={output} citations={sources} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Selecione o caso para iniciar. Você poderá conferir as fontes, editar o texto e baixar
              em Word ou PDF.
            </p>
          )}
          {sources.length > 0 && <SourcesBlock citations={sources} answer={output} />}
        </CardContent>
      </Card>
      {unsavedDialog}
    </div>
  );
}
