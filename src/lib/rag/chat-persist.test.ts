import { it, expect, vi } from "vitest";
import { persistChatTurn } from "../chat-rag.server";

it("salva pergunta e resposta com todos os campos obrigatórios do lote", async () => {
  const insert = vi.fn(async (rows: Record<string, unknown>[]) => {
    const required = ["input_kind", "user_id", "thread_id", "organization_id", "role", "content"];
    return { error: rows.some((r) => required.some((col) => !r[col])) ? { code: "23502" } : null };
  });
  const query = {
    select: () => query,
    eq: () => query,
    single: async () => ({ data: { title: "Conversa" } }),
  };
  const opts = {
    supabase: { from: (t: string) => (t === "ai_chat_messages" ? { insert } : query) },
    userId: "user",
    threadId: "thread",
    organizationId: "org",
    question: "Pergunta",
    content: "Resposta",
    citations: [],
    toolSteps: [],
    tier: "fast" as const,
  };
  await persistChatTurn({ ...opts, inputKind: "voice" });
  expect(insert.mock.calls[0]?.[0].map((m) => m.input_kind)).toEqual(["voice", "text"]);
  insert.mockResolvedValueOnce({ error: { code: "23502" } });
  await expect(persistChatTurn(opts)).rejects.toThrow(/salvar a resposta/);
});

it("retoma a consulta temporariamente indisponível e recusa documento sem trecho antes de chamar IA", async () => {
  const { prepareRagRun } = await import("../chat-rag.server");
  const limit = vi.fn(() => query);
  const order = vi
    .fn()
    .mockResolvedValueOnce({ error: { code: "57014" } })
    .mockResolvedValue({ data: [{ id: "doc", processing_status: "ready", document_chunks: [] }] });
  const query: Record<string, unknown> = {
    select: () => query,
    eq: () => query,
    limit,
    order,
    maybeSingle: async () => ({ data: { id: "case" } }),
  };
  const run = () =>
    prepareRagRun({
      supabase: { from: () => query },
      userId: "user",
      organizationId: "org",
      data: {
        case_id: "case",
        question: "valor",
        selected_doc_ids: ["doc"],
        thread_id: "thread",
        model_tier: "fast",
      },
    });
  await expect(run()).rejects.toThrow(/seleção/);
  expect(limit).toHaveBeenCalledWith(1, { referencedTable: "document_chunks" });
  expect(order).toHaveBeenCalledTimes(2);
  order.mockResolvedValue({ error: { code: "42501", message: "permission denied" } });
  await expect(run()).rejects.toThrow(/conferir os documentos/);
  expect(order).toHaveBeenCalledTimes(3);
});
