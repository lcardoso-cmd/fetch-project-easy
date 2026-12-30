import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export async function downloadBlob(url: string, body: unknown, filename: string) {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sessão expirada. Entre novamente para exportar.");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(body),
    });
    if (!res.ok || res.headers.get("content-type")?.includes("text/html")) {
      throw new Error("Não foi possível gerar o arquivo. Revise o documento e tente novamente.");
    }
    const blob = await res.blob();
    if (!blob.size) throw new Error("O arquivo retornou vazio.");
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Falha ao exportar.");
    return false;
  }
}
