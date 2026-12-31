import { describe, it, expect, vi } from "vitest";
import { blank } from "./core";
const { storage, files, edit } = vi.hoisted(() => {
  const files = new Map<string, Uint8Array>();
  const edit = vi.fn(async () => ({ data: true, error: null }));
  const storage = {
    getBucket: async () => ({ data: { public: false }, error: null }),
    from: () => ({
      list: async (prefix: string) => ({
        data: Array.from(files.keys())
          .filter((k) => k.startsWith(prefix + "/"))
          .sort()
          .reverse()
          .map((k) => ({ name: k.split("/").pop() })),
        error: null,
      }),
      upload: async (path: string, body: Uint8Array) => {
        if (files.has(path)) return { error: { message: "already exists" } };
        files.set(path, body);
        return { error: null };
      },
      download: async (path: string) => ({
        data: files.has(path) ? { text: () => new TextDecoder().decode(files.get(path)) } : null,
        error: null,
      }),
      remove: async (paths: string[]) => {
        for (const p of paths) files.delete(p);
        return { error: null };
      },
    }),
  };
  return { storage, files, edit };
});
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage,
    rpc: edit,
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: { id: "case" } }),
      };
      return q;
    },
  },
}));
import { issue, base, commitBook, latest, openPortal, revoke, shares, erase } from "./vault.server";
import { access, agentMemory } from "./service.server";
describe("Acesso ao quadro e portal", () => {
 it("recusa cópia em cache após remoção do índice de autorizações",async()=>{
  const r=await issue("org","cache","user","controle","Comunicado",1);
  const root=base("org","cache"),[m]=await shares(root);
  const key="access/"+m.id+".json",stale=files.get(key)!;
  expect((await openPortal(r.token)).message).toBe("Comunicado");
  await revoke(root,m.id);
  files.set(key,stale);
  try{await expect(openPortal(r.token)).rejects.toThrow(/revogado/)}finally{files.delete(key)}
 });
  it("nega caso sem visibilidade e escrita sem permissão", async () => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: vi.fn(async () => ({ data: { id: "a" }, error: null })),
    };
    const ctx = {
      supabase: { from: () => q, rpc: async () => ({ data: false, error: null }) },
      organizationId: "org",
      userId: "a",
    } as unknown as Parameters<typeof access>[0];
    expect((await access(ctx, "a")).editor).toBe(false);
    await expect(access(ctx, "a", true)).rejects.toThrow();
    q.maybeSingle.mockResolvedValueOnce({ data: null as never, error: null });
    await expect(access(ctx, "a")).rejects.toThrow();
  });
  it("nega substituição concorrente e isola organizações", async () => {
    const a = base("a", "z");
    await commitBook(a, { ...blank(), revision: 1 });
    await expect(commitBook(a, { ...blank(), revision: 1 })).rejects.toThrow(/Outra pessoa/);
    expect((await latest(a)).revision).toBe(1);
    expect((await latest(base("b", "z"))).revision).toBe(0);
    await erase(a);
  });
  it("retorna somente o texto liberado e impede revogação por outro caso", async () => {
    const r = await issue("org", "a", "user", "controle interno", "Comunicado", 1);
    expect(Object.keys(await openPortal(r.token)).sort()).toEqual(["at", "message", "until"]);
    expect(Array.from(files.keys()).join()).not.toContain(r.token);
    const root = base("org", "a"),
      [m] = await shares(root);
    await expect(revoke(base("org", "b"), m.id)).rejects.toThrow();
    edit.mockResolvedValueOnce({ data: false, error: null });
    await expect(openPortal(r.token)).rejects.toThrow();
    await revoke(root, m.id);
    await expect(openPortal(r.token)).rejects.toThrow();
    expect(files.size).toBe(0);
  });
  it("expira, isola e limpa o acesso junto com o caso", async () => {
    const r = await issue("org", "b", "user", "cliente", "Texto", 1);
    const clock = vi.spyOn(Date, "now").mockReturnValue(r.until + 1);
    try {
      await expect(openPortal(r.token)).rejects.toThrow();
    } finally {
      clock.mockRestore();
    }
    await erase(base("org", "b"));
    expect(files.size).toBe(0);
  });
  it("não inclui análises de fontes não selecionadas na memória", () => {
    const sources = [
      { id: "1", document: "a", name: "Autos.pdf", page: 2, local: 2, folio: 12, place: "", text: "Valor documentado" },
      { id: "2", document: "b", name: "Pagamento.pdf", page: 3, local: 3, folio: null, place: "", text: "Comprovante" },
    ];
    const record = {
      kind: "Fato",
      conclusion: "Confirmado",
      review: { decision: "Aprovado" },
      sources,
    };
    const b = { ...blank(), items: [record as never] };
    expect(agentMemory(b, ["a"], sources)).toEqual([]);
    expect(agentMemory(b, ["a", "b"], sources)).toHaveLength(1);
    expect(agentMemory(b, ["a", "b"], [sources[0]])).toEqual([]);
    expect(agentMemory(b, ["a", "b"], [{ ...sources[0], folio: 99 }, sources[1]])).toEqual([]);
    expect(agentMemory({ ...b, internal: ["b"] }, ["a", "b"], sources)).toEqual([]);
  });
});
