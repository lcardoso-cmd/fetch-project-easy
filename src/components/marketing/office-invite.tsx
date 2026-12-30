import { type FormEvent, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { registerInterest } from "@/lib/office-trial.functions";
import { PITCH } from "@/lib/marketing/pitch-content";

export function OfficeInvite({ open, onOpenChange }: { open: boolean; onOpenChange: (value: boolean) => void }) {
  const register = useServerFn(registerInterest);
  const [status, setStatus] = useState<"idle" | "pending" | "done" | "error">("idle");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "pending") return;
    const form = new FormData(e.currentTarget);
    const get = (key: string) => String(form.get(key) ?? "").trim();
    setStatus("pending");
    try {
      const result = await register({ data: { name: get("name"), email: get("email"), office: get("office"), website: get("website") } });
      setStatus(result.ok ? "done" : "error");
    } catch { setStatus("error"); }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="jm-invite sm:max-w-[460px]">
      {status === "done" ? <>
        <CheckCircle2 size={32} className="text-[var(--jm-reference)]"/>
        <DialogTitle>Pedido registrado</DialogTitle>
        <DialogDescription role="status">Seu interesse ficou registrado. Se o acesso for aprovado, você receberá o convite pelo e-mail informado. Não é necessário repetir o cadastro.</DialogDescription>
        <button className="office-action" onClick={() => onOpenChange(false)}>Voltar ao site</button>
      </> : <>
        <DialogTitle>Experimente o JurisMind</DialogTitle>
        <DialogDescription>{PITCH.cta.subtitle}</DialogDescription>
        <form onSubmit={submit}>
          <label>Nome<input required name="name" autoComplete="name" minLength={2} maxLength={100} pattern=".*\S.*" /></label>
          <label>E-mail profissional<input required name="email" autoComplete="email" type="email" maxLength={254} /></label>
          <label>Escritório <span>(opcional)</span><input name="office" autoComplete="organization" maxLength={120} /></label>
          <input hidden aria-hidden tabIndex={-1} autoComplete="off" name="website" />
          <small>Usaremos os dados para responder ao pedido. <Link target="_blank" to="/privacidade">Política de privacidade</Link></small>
          {status === "error" && <p role="alert">Não foi possível confirmar o cadastro. Confira os dados e tente novamente ou escreva para <a href={"mailto:" + PITCH.brand.contact}>{PITCH.brand.contact}</a>.</p>}
          <button className="office-action" type="submit" disabled={status === "pending"}>
            {status === "pending" ? "Registrando…" : "Solicitar convite"} <ArrowRight size={18} />
          </button>
        </form>
      </>}
    </DialogContent>
  </Dialog>;
}
