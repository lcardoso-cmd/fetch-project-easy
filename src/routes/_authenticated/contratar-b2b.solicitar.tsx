import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAccess } from "@/hooks/use-access";
import { useAuth } from "@/hooks/use-auth";
import {
  listB2bCatalog,
  createB2bRequest,
  registerB2bAttachment,
} from "@/lib/b2b-services.functions";
import { createUploadSignedUrl } from "@/lib/documents.functions";

const searchSchema = z.object({
  service: z.string().optional(),
  case_id: z.string().uuid().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/contratar-b2b/solicitar")({
  validateSearch: (s) => searchSchema.parse(s),
  component: HireB2bRequestForm,
});

const MAX_SIZE = 250 * 1024 * 1024;
const MAX_FILES = 8;

function HireB2bRequestForm() {
  const { user } = useAuth();
  const { organization } = useAccess();
  const { case_id, service } = Route.useSearch();
  if (!user || !organization) return <p role="status">Carregando escritório…</p>;
  const key = JSON.stringify([user.id, organization.id, case_id, service]);
  return <RequestForm key={key} draftKey={`b2b-request-draft:${key}`} />;
}

function RequestForm({ draftKey }: { draftKey: string }) {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useAuth();

  const catalogFn = useServerFn(listB2bCatalog);
  const createFn = useServerFn(createB2bRequest);
  const registerAttFn = useServerFn(registerB2bAttachment);
  const signUploadFn = useServerFn(createUploadSignedUrl);

  const { data: catalog = [] } = useQuery({
    queryKey: ["b2b-catalog"],
    queryFn: () => catalogFn(),
  });

  const savedDraft = useMemo(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      if (!raw) return null;
      return JSON.parse(raw) as {
        serviceSlug?: string;
        title?: string;
        description?: string;
        urgency?: "normal" | "alta" | "critica";
        deadline?: string;
        email?: string;
        phone?: string;
      };
    } catch {
      return null;
    }
  }, [draftKey]);

  // Rascunho salvo tem prioridade — preserva o que o usuário editou ao voltar
  // e reenviar. URL prefill (vindo do CTA) só preenche campos vazios.
  const [serviceSlug, setServiceSlug] = useState(savedDraft?.serviceSlug || search.service || "");
  const [title, setTitle] = useState(savedDraft?.title || search.title || "");
  const [description, setDescription] = useState(
    savedDraft?.description || search.description || "",
  );
  const [urgency, setUrgency] = useState<"normal" | "alta" | "critica">(
    savedDraft?.urgency ?? "normal",
  );
  const [deadline, setDeadline] = useState(savedDraft?.deadline ?? "");
  const [email, setEmail] = useState(savedDraft?.email ?? user?.email ?? "");
  const [phone, setPhone] = useState(savedDraft?.phone ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const selectedService = useMemo(
    () => catalog.find((c) => c.slug === serviceSlug),
    [catalog, serviceSlug],
  );

  // Ação manual para reaplicar o template do CTA (contexto do parecer),
  // caso o usuário queira descartar o rascunho e voltar ao pré-preenchido.
  const applyPrefillFromUrl = useCallback(() => {
    if (search.service) setServiceSlug(search.service);
    if (search.title) setTitle(search.title);
    if (search.description) setDescription(search.description);
    toast.success("Dados da solicitação reaplicados");
  }, [search.service, search.title, search.description]);

  // Persist draft on any change (debounced via microtask via effect deps).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasAny = serviceSlug || title || description || deadline || phone || urgency !== "normal";
    try {
      if (hasAny) {
        window.sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            serviceSlug,
            title,
            description,
            urgency,
            deadline,
            email,
            phone,
          }),
        );
      } else {
        window.sessionStorage.removeItem(draftKey);
      }
    } catch {
      /* storage full/blocked — ignore */
    }
  }, [draftKey, serviceSlug, title, description, urgency, deadline, email, phone]);

  const noticeShown = useRef(false);
  useEffect(() => {
    if (noticeShown.current) return;
    if (!catalog.length) return;
    const hasDraft = Boolean(
      savedDraft &&
      (savedDraft.description ||
        savedDraft.title ||
        savedDraft.phone ||
        savedDraft.deadline ||
        savedDraft.serviceSlug !== search.service),
    );
    const hasPrefill = Boolean(search.service && search.description);

    if (hasDraft) {
      noticeShown.current = true;
      toast.info("Rascunho restaurado", {
        description:
          "Recuperamos os dados que você havia preenchido. Arquivos anexados precisam ser selecionados novamente.",
        action: hasPrefill ? { label: "Usar template", onClick: applyPrefillFromUrl } : undefined,
        duration: 8000,
      });
      return;
    }
    // Feedback quando o usuário chegou pela URL/CTA mas algum campo veio vazio
    // ou inválido — avisar em vez de silenciar.
    const cameFromCta = Boolean(
      search.service || search.title || search.description || search.case_id,
    );
    if (cameFromCta) {
      const missing: string[] = [];
      if (!search.service?.trim()) missing.push("serviço");
      if (!search.title?.trim()) missing.push("título");
      if (!search.description?.trim()) missing.push("descrição");

      const unknownService = Boolean(
        search.service && !catalog.find((c) => c.slug === search.service),
      );

      if (unknownService) {
        noticeShown.current = true;
        toast.warning("Serviço não reconhecido", {
          description: `O serviço "${search.service}" não foi encontrado no catálogo B2B atual. Escolha um serviço válido abaixo antes de enviar.`,
          duration: 8000,
        });
        return;
      }

      if (search.service && !search.title && !search.description && !search.case_id) return;
      if (missing.length > 0) {
        noticeShown.current = true;
        toast.warning("Solicitação parcialmente pré-preenchida", {
          description: `Faltou preencher: ${missing.join(", ")}. Complete os campos destacados antes de enviar.`,
          duration: 8000,
        });
        return;
      }

      const svc = catalog.find((c) => c.slug === search.service);
      noticeShown.current = true;
      toast.success("Solicitação pré-preenchida", {
        description: svc
          ? `Serviço "${svc.title}" e contexto já foram preenchidos. Ajuste os detalhes antes de enviar.`
          : "Serviço e contexto já foram preenchidos. Ajuste os detalhes antes de enviar.",
      });
    }
  }, [
    catalog,
    search.service,
    search.title,
    search.description,
    search.case_id,
    savedDraft,
    applyPrefillFromUrl,
  ]);

  const handleFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) break;
      if (f.size > MAX_SIZE) {
        toast.error(`${f.name} excede 250 MB`);
        continue;
      }
      next.push(f);
    }
    setFiles(next);
  };

  const submit = async () => {
    if (!serviceSlug) return toast.error("Escolha um serviço.");
    if (title.trim().length < 3) return toast.error("Descreva um título mais claro.");
    if (description.trim().length < 10)
      return toast.error("Descreva melhor a demanda (mín. 10 caracteres).");
    if (!email) return toast.error("Informe o e-mail de contato.");
    if (!user) return toast.error("Sessão expirada. Recarregue a página.");

    setSubmitting(true);
    try {
      const created = await createFn({
        data: {
          service_slug: serviceSlug,
          title: title.trim(),
          description: description.trim(),
          urgency,
          desired_deadline: deadline || null,
          contact_email: email,
          contact_phone: phone || null,
          case_id: search.case_id ?? null,
        },
      });

      // Sobe os anexos, se houver
      for (const file of files) {
        const contentType = file.type || "application/octet-stream";
        const { path, signedUrl } = await signUploadFn({
          data: {
            case_id: search.case_id,
            filename: file.name,
            file_type: contentType,
            file_size: file.size,
            relative_path: `b2b-requests/${created.id}/${file.name}`,
          },
        });
        const uploadResponse = await fetch(signedUrl, {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body: file,
        });
        if (!uploadResponse.ok) {
          toast.error(`Falha ao enviar ${file.name} (HTTP ${uploadResponse.status})`);
          continue;
        }
        await registerAttFn({
          data: {
            request_id: created.id,
            file_name: file.name,
            storage_path: path,
            mime_type: contentType,
            size_bytes: file.size,
            visibility: "client",
          },
        });
      }

      toast.success("Solicitação enviada à B2B");
      try {
        window.sessionStorage.removeItem(draftKey);
      } catch {
        /* ignore */
      }
      navigate({ to: "/contratar-b2b/$requestId", params: { requestId: created.id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao enviar solicitação");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/contratar-b2b" })}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        Voltar ao catálogo
      </Button>

      <div className="space-y-1">
        <h1 className="text-page-title text-[var(--ink)] [overflow-wrap:anywhere]">Solicitar proposta à B2B</h1>
        <p className="text-sm text-muted-foreground">
          Descreva sua demanda. A equipe da B2B retorna com um plano de trabalho e proposta
          comercial.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Serviço</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Tipo de serviço *</Label>
            <Select value={serviceSlug} onValueChange={setServiceSlug}>
              <SelectTrigger
                aria-invalid={!serviceSlug}
                className={!serviceSlug ? "border-destructive focus-visible:ring-destructive" : ""}
              >
                <SelectValue placeholder="Selecione o serviço" />
              </SelectTrigger>
              <SelectContent>
                {catalog.map((s) => (
                  <SelectItem key={s.slug} value={s.slug}>
                    {s.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!serviceSlug && (
              <p className="text-xs text-destructive" role="alert">
                Selecione um serviço para continuar.
              </p>
            )}
            {selectedService && (
              <p className="text-xs text-muted-foreground">{selectedService.description}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Título curto *</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Parecer contábil em ação de apuração de haveres"
              aria-invalid={title.trim().length < 3}
              className={
                title.trim().length < 3 ? "border-destructive focus-visible:ring-destructive" : ""
              }
            />
            {title.trim().length < 3 && (
              <p className="text-xs text-destructive" role="alert">
                Informe um título com pelo menos 3 caracteres.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Descrição da demanda *</Label>
            <Textarea
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contexto do caso, objeto do trabalho, quesitos ou pontos relevantes."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Urgência</Label>
              <Select value={urgency} onValueChange={(v) => setUrgency(v as typeof urgency)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="alta">Alta</SelectItem>
                  <SelectItem value="critica">Crítica</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Prazo desejado</Label>
              <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contato</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>E-mail *</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Telefone</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 90000-0000"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Documentos (opcional)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Até {MAX_FILES} arquivos, 250 MB cada. Petições, contratos, laudos ou planilhas que
            ajudem a equipe a dimensionar o trabalho.
          </p>
          <Input type="file" multiple onChange={(e) => handleFiles(e.target.files)} />
          {files.length > 0 && (
            <ul className="text-sm space-y-1">
              {files.map((f, i) => (
                <li
                  key={`${f.name}-${i}`}
                  className="flex items-center justify-between border rounded-md px-3 py-2"
                >
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    className="text-xs text-muted-foreground hover:text-destructive"
                  >
                    remover
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-sm leading-relaxed text-muted-foreground">
        Ao enviar, você compartilha com a B2B Consulting os dados da solicitação e os anexos
        selecionados.
        {search.case_id && " A solicitação inclui a referência ao caso."} Confira se tem autorização
        para compartilhar esse material. O envio não formaliza a contratação.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="ghost"
          onClick={() => navigate({ to: "/contratar-b2b" })}
          disabled={submitting}
        >
          Cancelar
        </Button>
        <Button onClick={submit} disabled={submitting}>
          {submitting ? "Enviando..." : "Enviar solicitação"}
        </Button>
      </div>
    </div>
  );
}
