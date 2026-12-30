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
