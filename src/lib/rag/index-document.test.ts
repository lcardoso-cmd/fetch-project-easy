import { afterEach, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { indexDocumentCore } from "./index-document.server";
import { visionExtractPdfSlice, visionDescribePdfSlice } from "../ai.server";
import { withIndexStatus, isDocUsable, isReading } from "../documents/usable";

vi.mock("../ai.server", () => ({
  embedTexts: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2])),
  visionExtractPdfSlice: vi.fn(async (_bytes: Uint8Array, _name: string, pages: number[]) =>
    pages
      .map(
        (p) =>
          "--- Página " + p + " ---\nTexto digitalizado de teste\n--- Fim da Página " + p + " ---",
      )
      .join("\n"),
  ),
  visionDescribePdfSlice: vi.fn(async () => ""),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("separa a leitura parcial utilizável de um registro concluído sem trechos", () => {
  for (const state of ["partial: 0 página(s) lidas como texto", "ready"]) {
    const empty = withIndexStatus({ processing_status: state, document_chunks: [{ count: 0 }] });
    expect(isDocUsable(empty.processing_status)).toBe(false);
    expect(isReading(empty.processing_status)).toBe(false);
    expect(
      withIndexStatus({ processing_status: state, document_chunks: [{ count: 2 }] })
        .processing_status,
    ).toBe(state);
  }
  expect(
    withIndexStatus({ processing_status: "queued", document_chunks: [{ count: 12 }] })
      .processing_status,
  ).toBe("queued");
});

async function fixture(n: number, scanned?: number) {
  const source = await PDFDocument.create();
  const seal = await source.embedPng(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  for (let i = 1; i <= n; i++) {
    const page = source.addPage([595, 842]);
    if (i === scanned) page.drawImage(seal, { x: 0, y: 0, width: 595, height: 842 });
    else {
      page.drawImage(seal, { x: 10, y: 790, width: 36, height: 36 });
      page.drawText("Documento de teste, cláusula de prazo " + i + " para manifestação.", {
        x: 20,
        y: 670,
        size: 12,
      });
    }
  }
  const bytes = Uint8Array.from(await source.save());
  const doc = {
    id: "doc",
    case_id: "case",
    storage_path: "demo/teste.pdf",
    file_type: "application/pdf",
    filename: "teste.pdf",
    page_offset: 200,
    file_size: bytes.length,
    extracted_text: "",
    processing_status: "queued",
  };
  const chunks: Array<{
    content: string;
    page_start: number;
    chunk_index: number;
    source_kind: string;
    metadata: { index_run_id: string };
  }> = [];
  const url = "https://local.invalid/teste.pdf";
  vi.stubGlobal("fetch", async (u: string, options?: RequestInit) => {
    if (u !== url) throw Error("Requisição externa inesperada");
    const range = new Headers(options?.headers).get("range");
    if (!range) return new Response(bytes.slice());
    const [start, end] = range.slice(6).split("-").map(Number);
    const last = Math.min(bytes.length - 1, end);
    return new Response(bytes.slice(start, last + 1), {
      status: 206,
      headers: { "content-range": "bytes " + start + "-" + last + "/" + bytes.length },
    });
  });
  // Armazenamento isolado. PDF.js, recorte, classificação e indexação são os do produto.
  const db = {
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: url } }) }) },
    from: (table: string) => ({
      eq() {
        return this;
      },
      not() {
        return this;
      },
      order() {
        return this;
      },
      select() {
        return this;
      },
      single() {
        return { data: doc };
      },
      limit() {
        return { data: chunks.slice(-1) };
      },
      update(values: object) {
        if (table === "documents") Object.assign(doc, values);
        return this;
      },
      insert(rows: typeof chunks) {
        chunks.push(...rows);
        return {};
      },
      delete() {
        return this;
      },
      or() {
        return {};
      },
      get count() {
        return chunks.length;
      },
    }),
  } as unknown as SupabaseClient;
  return {
    doc,
    chunks,
    args: { supabase: db, documentId: doc.id, userId: "owner", organizationId: "office" },
  };
}

it("retoma um PDF com selos depois da janela 20 e preserva paginação e trechos", async () => {
  const { doc, chunks, args } = await fixture(23);
  const a = await indexDocumentCore({ ...args, deadlineAt: Date.now() - 1 });
  expect(a.incomplete).toBe(true);
  expect(a.pages_done).toBe(20);
  const b = await indexDocumentCore({ ...args, resumeProgress: a.resume_progress });
  expect(b.incomplete).toBeFalsy();
  expect(b.pages_done).toBe(23);
  expect(b.chunks).toBe(chunks.length);
  expect(chunks.every((c) => c.metadata.index_run_id === a.resume_progress?.run_id)).toBe(true);
  expect(chunks[0].page_start).toBe(201);
  expect(new Set(chunks.map((c) => c.chunk_index)).size).toBe(chunks.length);
  for (let i = 1; i <= 23; i++)
    expect(doc.extracted_text.split("prazo " + i + " para")).toHaveLength(2);
  expect(doc.processing_status).toBe("ready");
  expect(visionExtractPdfSlice).not.toHaveBeenCalled();
  expect(visionDescribePdfSlice).not.toHaveBeenCalled();
});
it("não gasta OCR em texto com selo mesmo se o usuário pedir a revisão por imagem", async () => {
  const { args } = await fixture(3);
  const out = await indexDocumentCore({ ...args, forceVision: true });
  expect(out.vision_pages).toBe(0);
  expect(visionExtractPdfSlice).not.toHaveBeenCalled();
});
it("em PDF misto envia apenas a página sem texto ao OCR e a vincula à folha original", async () => {
  const { chunks, args } = await fixture(3, 2);
  const out = await indexDocumentCore({ ...args, forceVision: true });
  expect(visionExtractPdfSlice).toHaveBeenCalledTimes(1);
  expect(vi.mocked(visionExtractPdfSlice).mock.calls[0][2]).toEqual([2]);
  expect(out.vision_pages).toBe(1);
  expect(chunks.find((c) => c.content.includes("digitalizado"))?.page_start).toBe(202);
});
