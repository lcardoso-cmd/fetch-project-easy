import { useEffect, useRef, useState } from "react";
import { Loader2, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";

// Renderiza explicitamente a página da parte. Um leitor de PDF embarcado pode
// ignorar o fragmento #page e deixar o advogado na primeira folha.
export function SourcePage({ url, page }: { url: string; page: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [zoom, setZoom] = useState(1);
  function rotate() {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const copy = document.createElement("canvas");
    copy.width = node.width;
    copy.height = node.height;
    const temp = copy.getContext("2d");
    if (!temp) return;
    temp.drawImage(node, 0, 0);
    node.width = copy.height;
    node.height = copy.width;
    ctx.save();
    ctx.translate(0, node.height);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(copy, 0, 0);
    ctx.restore();
    copy.width = copy.height = 0;
    setZoom(1);
    node.parentElement?.scrollTo(0, 0);
  }
  useEffect(() => {
    let alive = true;
    let stop: (() => void) | undefined;
    setStatus("loading");
    setZoom(1);
    async function render() {
      const { getResolvedPDFJS } = await import("unpdf");
      const api = await getResolvedPDFJS();
      if (!alive) return;
      const options = {
        url: url.split("#")[0],
        disableAutoFetch: true,
        disableStream: true,
        isEvalSupported: false,
        enableXfa: false,
        rangeChunkSize: 262144,
      };
      const task = api.getDocument(options);
      stop = () => {
        void task.destroy().catch(() => {});
      };
      const file = await task.promise;
      if (!alive) return;
      if (!Number.isSafeInteger(page) || page < 1 || page > file.numPages)
        throw Error("Página fora do PDF");
      const sheet = await file.getPage(page);
      if (!alive || !canvas.current) return;
      const node = canvas.current;
      const box = sheet.getViewport({ scale: 1 });
      const scale = Math.min(1700 / box.width, 2600 / box.height, 3);
      const viewport = sheet.getViewport({ scale });
      node.width = Math.ceil(viewport.width);
      node.height = Math.ceil(viewport.height);
      const ctx = node.getContext("2d");
      if (!ctx) throw Error("Não foi possível renderizar");
      const rendering = sheet.render({ canvas: node, canvasContext: ctx, viewport });
      stop = () => {
        rendering.cancel();
        void task.destroy().catch(() => {});
      };
      await rendering.promise;
      if (!alive) return;
      setStatus("ready");
      sheet.cleanup();
      void task.destroy().catch(() => {});
      stop = undefined;
    }
    void render().catch(() => {
      if (alive) setStatus("error");
    });
    return () => {
      alive = false;
      stop?.();
    };
  }, [url, page]);
  return (
    <div className="relative h-full overflow-hidden bg-muted">
      {status === "loading" && (
        <div className="grid h-full place-items-center" role="status">
          <Loader2 className="animate-spin" aria-label="Abrindo a página citada" />
        </div>
      )}
      {status === "error" && (
        <p className="p-5 text-sm" role="alert">
          A visualização desta página falhou. Abra o arquivo original e vá à página {page}.
        </p>
      )}
      {status === "ready" && (
        <div className="absolute right-2 top-2 flex overflow-hidden rounded-md border bg-card shadow-sm">
          <button
            type="button"
            aria-label="Girar página à esquerda"
            className="grid size-11 place-items-center"
            onClick={rotate}
          >
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            className="grid size-11 place-items-center disabled:opacity-40"
            disabled={zoom <= 1}
            aria-label="Reduzir página"
            onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
          >
            <ZoomOut size={18} />
          </button>
          <button
            type="button"
            className="grid size-11 place-items-center disabled:opacity-40"
            disabled={zoom >= 3}
            aria-label="Ampliar página"
            onClick={() => setZoom((z) => Math.min(3, z + 0.5))}
          >
            <ZoomIn size={18} />
          </button>
        </div>
      )}
      <div className="h-full overflow-auto overscroll-contain">
        <canvas
          ref={canvas}
          aria-label={`Página ${page} do arquivo`}
          className="mx-auto block h-auto max-w-none"
          style={{ width: zoom * 100 + "%", visibility: status === "ready" ? "visible" : "hidden" }}
        />
      </div>
    </div>
  );
}
