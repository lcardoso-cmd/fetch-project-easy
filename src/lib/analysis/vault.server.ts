import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { blank, type Book } from "./core";
const bucket = "jm-case-analysis-v1";
const storage = () => supabaseAdmin.storage.from(bucket);
let initialized = false;
async function ready(create = false) {
  if (initialized) return true;
  const api = supabaseAdmin.storage;
  let result = await api.getBucket(bucket);
  if (
    result.error &&
    (/bucket not found|bucket does not exist/i.test(result.error.message) ||
      String((result.error as { statusCode?: string }).statusCode) === "404")
  ) {
    if (!create) return false;
    await api.createBucket(bucket, {
      public: false,
      allowedMimeTypes: ["application/json"],
      fileSizeLimit: 8388608,
    });
    result = await api.getBucket(bucket);
  }
  if (result.error || !result.data || result.data.public !== false)
    throw Error("Armazenamento privado da análise indisponível.");
  initialized = true;
  return true;
}
export const base = (org: string, caseId: string) => "cases/" + org + "/" + caseId;
async function put(path: string, data: unknown) {
  await ready(true);
  const body = new TextEncoder().encode(JSON.stringify(data));
  if (body.length > 8388608) throw Error("Versão muito grande. Reduza os trechos associados.");
  const { error } = await storage().upload(path, body, {
    upsert: false,
    contentType: "application/json",
    cacheControl: "0",
  });
  if (error)
    throw Error(
      /exist|duplicate/i.test(error.message)
        ? "Outra pessoa salvou antes. Recarregue e confira a nova versão."
        : "Falha ao gravar a versão privada.",
    );
}
async function read<T>(path: string): Promise<T> {
  const { data, error } = await storage().download(path);
  if (error || !data) throw Error("Registro indisponível.");
  return JSON.parse(await data.text()) as T;
}
const file = (rev: number) => String(rev).padStart(12, "0") + ".json";
export async function latest(root: string, rev?: number): Promise<Book> {
  if (!(await ready())) return blank();
  if (rev) return read<Book>(root + "/versions/" + file(rev));
  const { data, error } = await storage().list(root + "/versions", {
    limit: 1,
    sortBy: { column: "name", order: "desc" },
  });
  if (error) throw Error("Não foi possível consultar o histórico.");
  return data?.length ? read<Book>(root + "/versions/" + data[0].name) : blank();
}
export const commitBook = (root: string, b: Book) => put(root + "/versions/" + file(b.revision), b);
type Share = {
  org: string;
  caseId: string;
  by: string;
  label: string;
  message: string;
  until: number;
  at: number;
};
const linkFile = (id: string) => "access/" + id + ".json";
async function handle(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
}
export async function issue(
  org: string,
  caseId: string,
  by: string,
  label: string,
  message: string,
  days: number,
) {
  const token = crypto.randomUUID() + crypto.randomUUID(),
    id = await handle(token),
    at = Date.now(),
    until = at + days * 86400000;
  const meta = { label, at, until, id };
  if ((await shares(base(org, caseId))).length >= 100)
    throw Error("Revogue acessos antigos antes de emitir mais links.");
  await put(base(org, caseId) + "/shares/" + id + ".json", meta);
  await put(linkFile(id), { org, caseId, by, label, message, until, at });
  return { token, until };
}
export async function shares(root: string) {
  if (!(await ready())) return [];
  const { data, error } = await storage().list(root + "/shares", {
    limit: 100,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw Error("Não foi possível consultar os acessos.");
  return Promise.all(
    (data ?? []).map(async (r) => {
      const m = await read<{ label: string; id: string; until: number }>(
        root + "/shares/" + r.name,
      );
      return { id: m.id, label: m.label, date: r.created_at ?? 0, until: m.until };
    }),
  );
}
// Downloaded objects can still be served from a storage cache after DELETE.
// Authorize against the case's active index on every read, including cached downloads.
async function listed(root:string, id:string){
 const name=id+".json";
 const {data,error}=await storage().list(root+"/shares",{limit:100,search:name});
 if(error||!data)throw Error("Não foi possível verificar a autorização.");
 return data.some(file=>file.name===name);
}
export async function revoke(root: string, id: string) {
  const meta = await read<{ id: string }>(root + "/shares/" + id + ".json");
  if (meta.id !== id) throw Error("Acesso indisponível.");
  const removed=await storage().remove([root+"/shares/"+id+".json"]);
  if(removed.error||await listed(root,id)) throw Error("Não foi possível confirmar a revogação.");
  const {error}=await storage().remove([linkFile(id)]);
  if(error)throw Error("Acesso bloqueado. Falha ao remover a cópia do comunicado.");
}
export async function openPortal(token: string) {
  const invalid = "Link expirado, revogado ou inválido.";
  try {
    const id=await handle(token);
    const share = await read<Share>(linkFile(id));
    if (!(share.until > Date.now())) throw Error(invalid);
    const { data } = await supabaseAdmin
      .from("cases")
      .select("id")
      .eq("organization_id", share.org)
      .eq("id", share.caseId)
      .maybeSingle();
    if (!data) throw Error(invalid);
    const check = await supabaseAdmin.rpc("user_can_edit_case", {
      _case_id: share.caseId,
      _user_id: share.by,
    });
    if (check.error || !check.data) throw Error(invalid);
    if(!(await listed(base(share.org,share.caseId),id)) || share.until<=Date.now())throw Error(invalid);
    return { message: share.message, at: share.at, until: share.until };
  } catch {
    throw Error(invalid);
  }
}
export async function erase(root: string) {
  if (!(await ready())) return;
  for (const folder of ["shares", "versions"]) {
    const path = root + "/" + folder;
    for (;;) {
      const { data, error } = await storage().list(path, { limit: 100 });
      if (error) throw error;
      if (!data?.length) break;
      if (folder === "shares") {
        const del = await storage().remove(data.map((x) => "access/" + x.name));
        if (del.error) throw del.error;
      }
      const del = await storage().remove(data.map((x) => path + "/" + x.name));
      if (del.error) throw del.error;
    }
  }
}
