import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ArrowRight,
  ArrowDown,
  Search,
  FileText,
  Layers,
  Sparkles,
  ShieldCheck,
  Workflow,
  FileSearch,
  Gauge,
  Users,
  Check,
  X,
  Quote,
  BookOpen,
  Scale,
  CalendarClock,
  FileSpreadsheet,
  Presentation,
  CheckCircle2,
  Upload,
  MessageSquare,
  Download,
} from "lucide-react";
import { JurisMindMark, JURISMIND_CONTEXT } from "@/components/brand/jurismind-mark";
import { OutputShowcase } from "@/components/marketing/output-showcase";
import { ThemeToggle } from "@/components/theme-toggle";
import { DeckDownloadButton } from "@/components/marketing/deck-download-button";
import { PITCH } from "@/lib/marketing/pitch-content";
import { useAuth } from "@/hooks/use-auth";
import socialImage from "@/assets/jurismind-case-agent-og.jpg.asset.json";

const SITE = "https://jurismind.b2bconsulting.com.br/";
const OG_IMAGE = `https://jurismind.b2bconsulting.com.br${socialImage.url}`;
const TITLE = "JurisMind AI | Tecnologia jurídica da B2B Consulting";
const DESCRIPTION = PITCH.hero.subtitle;

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: SITE },
      { property: "og:type", content: "website" },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "JurisMind AI — transforme cada caso em um agente de IA que trabalha para você" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: SITE }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "JurisMind AI",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: SITE,
          description: DESCRIPTION,
          publisher: { "@type": "Organization", name: "B2B Consulting" },
        }),
      },
    ],
  }),
});

/**
 * Ícones por chave. Todo o texto vem de `PITCH` — fonte única compartilhada
 * com a apresentação em PDF (asset estático servido por `/api/public/deck`).
 */
const FLOW_ICONS: Record<string, typeof Search> = {
  localizar: Search,
  organizar: Layers,
  produzir: FileText,
  apresentar: Presentation,
  conduzir: CalendarClock,
};

const TECH_ICONS: Record<string, typeof Search> = {
  significado: Sparkles,
  textual: BookOpen,
  fusao: Layers,
  rerank: Workflow,
};

const LAYER_ICONS: Record<string, typeof Search> = {
  inteligencia: Sparkles,
  operacao: Workflow,
  governanca: ShieldCheck,
};

const DELIVERABLE_ICONS: Record<string, typeof Search> = {
  analise: FileSearch,
  peca: FileText,
  planilha: FileSpreadsheet,
  apresentacao: Presentation,
  tarefa: CalendarClock,
  jurisprudencia: Scale,
};

const GOVERNANCE_ICONS: Record<string, typeof Search> = {
  usuarios: Users,
  historico: FileSearch,
  tokens: Gauge,
  orcamento: ShieldCheck,
};

const FLOW = PITCH.flow.items.map((i) => ({ ...i, icon: FLOW_ICONS[i.key] ?? Search }));
const TECH = PITCH.intelligence.items.map((i) => ({ ...i, icon: TECH_ICONS[i.key] ?? Sparkles }));
const LAYERS = PITCH.platform.items.map((i) => ({ ...i, icon: LAYER_ICONS[i.key] ?? Layers }));
const DELIVERABLES = PITCH.deliverables.items.map((i) => ({
  ...i,
  icon: DELIVERABLE_ICONS[i.key] ?? FileText,
}));
const GOVERNANCE = PITCH.governance.items.map((i) => ({
  ...i,
  icon: GOVERNANCE_ICONS[i.key] ?? ShieldCheck,
}));

const GUIDE_ICONS: Record<string, typeof Upload> = {
  subir: Upload,
  pedir: MessageSquare,
  revisar: FileSearch,
  exportar: Download,
};

const GUIDE_STEPS = PITCH.guideHighlight.steps.map((i) => ({
  ...i,
  icon: GUIDE_ICONS[i.key] ?? BookOpen,
}));

function LoginButton({
  size = "default",
  className,
  variant = "ghost",
  label = "Entrar",
}: {
  size?: "default" | "lg";
  className?: string;
  variant?: "ghost" | "outline" | "default";
  label?: string;
}) {
  return (
    <Button
      size={size}
      variant={variant}
      asChild
      className={`whitespace-nowrap ${className ?? ""}`}
    >
      <Link to="/entrar">{label}</Link>
    </Button>
  );
}

function TrialSignupButton({
  size = "lg",
  className,
  label = "Entrar no JurisMind",
}: {
  size?: "default" | "lg";
  className?: string;
  label?: string;
}) {
  return (
    <Button size={size} asChild className={`whitespace-nowrap ${className ?? ""}`}>
      <Link to="/entrar">
        {label}
        <ArrowRight className="ml-2 h-4 w-4" />
      </Link>
    </Button>
  );
}

function OpenDashboardButton({
  size = "lg",
  className,
  label = "Abrir meu painel",
}: {
  size?: "default" | "lg";
  className?: string;
  label?: string;
}) {
  return (
    <Button size={size} asChild className={`whitespace-nowrap ${className ?? ""}`}>
      <Link to="/painel">
        {label}
        <ArrowRight className="ml-2 h-4 w-4" />
      </Link>
    </Button>
  );
}

function LearnMoreButton({ className }: { className?: string }) {
  return (
    <Button
      size="lg"
      variant="outline"
      asChild
      className={`whitespace-nowrap ${className ?? ""}`}
    >
      <a href="#entregas">Ver o que o JurisMind entrega</a>
    </Button>
  );
}


function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="jm-public min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2">
            <JurisMindMark size={28} context={JURISMIND_CONTEXT.header} />
            <span className="whitespace-nowrap text-[17px] font-semibold tracking-tight text-[var(--ink)]">
              JurisMind AI
            </span>
          </Link>
          <nav className="hidden items-center gap-4 text-[14px] text-muted-foreground xl:flex">
            <a href="#fluxo" className="whitespace-nowrap hover:text-foreground">
              Fluxo do caso
            </a>
            <a href="#entregas" className="whitespace-nowrap hover:text-foreground">
              Entregas
            </a>
            <a href="#guia" className="whitespace-nowrap hover:text-foreground">
              Guia
            </a>
            <a href="#inteligencia" className="whitespace-nowrap hover:text-foreground">
              Inteligência
            </a>
            <a href="#jurisprudencia" className="whitespace-nowrap hover:text-foreground">
              Jurisprudência
            </a>
            <a href="#plataforma" className="whitespace-nowrap hover:text-foreground">
              Plataforma
            </a>
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            {user ? (
              <OpenDashboardButton size="default" label="Painel" />
            ) : (
              <>
                <LoginButton variant="default" />
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 md:py-20 lg:grid-cols-[1.06fr_1fr] lg:gap-16 lg:py-24">
          <div>
            <a href="https://www.b2bconsulting.com.br/tecnologia" className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-[var(--jm-action)] hover:underline underline-offset-4">{PITCH.hero.eyebrow}</a>
            <h1 className="mt-5 max-w-xl text-balance text-[clamp(2.35rem,4.4vw,4.25rem)] font-heading font-normal leading-[1.09] tracking-[-.025em] text-[var(--ink)]">{PITCH.hero.title}</h1>
            <p className="mt-5 max-w-xl text-[18px] leading-relaxed text-muted-foreground">{PITCH.hero.subtitle}</p>
            <p className="mt-4 text-sm font-medium text-[var(--ink)]">Em desenvolvimento e validação · Acesso por convite</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {user ? <OpenDashboardButton /> : <TrialSignupButton />}
              <LearnMoreButton className="border-border bg-card text-foreground hover:bg-muted" />
            </div>
            <DeckDownloadButton size="default" variant="ghost" className="mt-3 px-0 text-[var(--jm-action)]" />
          </div>
          <figure className="min-w-0 border-y border-border bg-card px-5 py-6 sm:px-8">
            <figcaption className="flex items-center justify-between gap-4 border-b pb-5">
              <span className="flex items-center gap-2 font-semibold"><JurisMindMark context={JURISMIND_CONTEXT.header} size={24} /> Meu dia</span>
              <span className="text-xs text-muted-foreground">Exemplo ilustrativo</span>
            </figcaption>
            <ul className="divide-y">
              {[
                {icon:FileText, type:"Documento", title:"Conferir o laudo pericial", detail:"Reequilíbrio contratual"},
                {icon:FileSpreadsheet, type:"Tarefa", title:"Revisar a memória de cálculo", detail:"Apuração de haveres"},
                {icon:CalendarClock, type:"Agenda", title:"Reunião com o perito", detail:"Reequilíbrio contratual"},
              ].map(({icon:Icon,type,title,detail})=><li key={type} className="flex items-start gap-4 py-5 last:pb-1">
                <Icon className="mt-0.5 size-5 shrink-0 text-[var(--jm-action)]" aria-hidden/>
                <div><span className="text-xs text-muted-foreground">{type}</span>
                  <p className="mt-1 text-base font-semibold tracking-tight">{title}</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">{detail}</p></div>
              </li>)}
            </ul>
          </figure>
        </section>

        {/* 2 · FLUXO ÚNICO */}
        <section id="fluxo" className="border-b bg-card">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
                {PITCH.flow.title}
              </h2>
              <p className="mt-3 text-lg text-muted-foreground">
                {PITCH.flow.subtitle}
              </p>
            </div>

            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {FLOW.map((s) => (
                <li key={s.n} className="rounded-md border bg-background p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-md bg-accent/15 text-accent-foreground dark:text-accent">
                      <s.icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="font-sans text-sm font-semibold text-muted-foreground">
                      {s.n}
                    </span>
                  </div>
                  <h3 className="mt-4 font-sans text-base font-semibold text-foreground">{s.t}</h3>
                  <p className="mt-2 text-base leading-relaxed text-muted-foreground">{s.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 2.5 · DESTAQUE DO GUIA */}
        <section id="guia" className="border-y bg-brand-navy text-brand-on-navy">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-brand-cyan">
                <BookOpen className="h-4 w-4" aria-hidden />
                {PITCH.guideHighlight.eyebrow}
              </span>
              <h2 className="mt-4 font-heading text-[1.85rem] font-normal tracking-tight md:text-4xl">
                {PITCH.guideHighlight.title}
              </h2>
              <p className="mt-4 text-lg text-brand-on-navy/85">
                {PITCH.guideHighlight.subtitle}
              </p>
            </div>

            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {GUIDE_STEPS.map((s) => (
                <li
                  key={s.key}
                  className="rounded-md border border-brand-on-navy/15 bg-brand-on-navy/5 p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-md bg-white/10 text-brand-cyan">
                      <s.icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="font-sans text-sm font-semibold text-brand-on-navy/60">
                      {s.n}
                    </span>
                  </div>
                  <h3 className="mt-4 font-sans text-base font-semibold text-brand-on-navy">
                    {s.t}
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-brand-on-navy/80">{s.d}</p>
                </li>
              ))}
            </ol>

            <div className="mt-10 flex flex-col items-center justify-center gap-3 lg:flex-row lg:flex-nowrap [&>*]:w-full lg:[&>*]:w-auto">
              <Button
                asChild
                size="lg"
                className="whitespace-nowrap bg-card text-foreground hover:bg-muted"
              >
                <Link to="/guia/automatizar-peticoes-juridicas-ia">
                  {PITCH.guideHighlight.ctaPrimary}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="whitespace-nowrap border-brand-on-navy/35 bg-transparent text-brand-on-navy hover:bg-brand-on-navy/10"
              >
                <Link
                  to="/entrar"
                  search={{ origem: "guia_home" }}
                >
                  {PITCH.guideHighlight.ctaSecondary}
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* 3 · DEMONSTRAÇÃO DAS ENTREGAS */}
        <section id="entregas" className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
              {PITCH.deliverables.title}
            </h2>
            <p className="mt-3 text-lg text-muted-foreground">
              {PITCH.deliverables.subtitle}
            </p>
          </div>
          <div className="mt-8">
            <OutputShowcase />
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DELIVERABLES.map((d) => (
              <div key={d.t} className="rounded-md border bg-card p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <d.icon className="h-4 w-4" aria-hidden />
                </span>
                <h3 className="mt-4 font-sans text-base font-semibold text-foreground">{d.t}</h3>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">{d.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4 · INTELIGÊNCIA (RAG explicado pelo resultado) */}
        <section id="inteligencia" className="border-y bg-card">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
                {PITCH.intelligence.title}
              </h2>
              <p className="mt-3 text-lg text-muted-foreground">
                {PITCH.intelligence.subtitle}
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {TECH.map((c) => (
                <div key={c.t} className="rounded-md border bg-background p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <c.icon className="h-4 w-4" aria-hidden />
                  </span>
                  <h3 className="mt-4 font-sans text-base font-semibold text-foreground">{c.t}</h3>
                  <p className="mt-2 text-base leading-relaxed text-muted-foreground">{c.d}</p>
                </div>
              ))}
            </div>

            <div className="mt-10 rounded-md border border-accent/40 bg-accent/5 p-6 md:p-8">
              <p className="font-heading text-xl font-bold text-foreground">
                {PITCH.intelligence.ragTitle}
              </p>
              <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
                {PITCH.intelligence.ragBody}
              </p>
              <p className="mt-3 text-base font-medium text-foreground">
                {PITCH.intelligence.ragNote}
              </p>
            </div>

            <Accordion type="single" collapsible className="mx-auto mt-8 max-w-3xl">
              <AccordionItem value="termos">
                <AccordionTrigger className="text-base">
                  Termos técnicos utilizados nessa etapa
                </AccordionTrigger>
                <AccordionContent className="space-y-2 text-base leading-relaxed text-muted-foreground">
                  {PITCH.intelligence.glossary.map((g) => (
                    <p key={g.key}>
                      <strong className="text-foreground">{g.t}:</strong> {g.d}
                    </p>
                  ))}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </section>

        {/* 5 · JURISPRUDÊNCIA */}
        <section id="jurisprudencia" className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <div className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-sm font-semibold text-foreground">
                <Scale className="h-4 w-4 text-accent-foreground/90 dark:text-accent" aria-hidden />
                {PITCH.jurisprudence.badge}
              </span>
              <h2 className="mt-4 font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
                {PITCH.jurisprudence.title}
              </h2>
              <p className="mt-4 text-lg text-muted-foreground">
                {PITCH.jurisprudence.subtitle}
              </p>
              <ul className="mt-5 space-y-3 text-base text-foreground">
                {PITCH.jurisprudence.bullets.map((i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent-foreground dark:text-accent">
                      <Check className="h-3 w-3" aria-hidden />
                    </span>
                    <span>{i}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-md border bg-card p-5">
              <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {PITCH.jurisprudence.exampleLabel}
              </p>
              <div className="mt-3 space-y-3">
                {PITCH.jurisprudence.examples.map((j) => (
                  <div key={j.ref} className="rounded-md border bg-background p-3">
                    <p className="flex flex-wrap items-center gap-x-2 text-base font-semibold text-foreground">
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">
                        [{j.ref}]
                      </span>
                      {j.court}
                      <span className="font-normal text-muted-foreground">
                        · {j.panel} · {j.date}
                      </span>
                    </p>
                    <p className="mt-1 text-base text-muted-foreground">{j.title}</p>
                    <p className="mt-1 text-sm font-medium text-primary">
                      Abrir no site oficial do tribunal
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                {PITCH.jurisprudence.disclaimer}
              </p>
            </div>
          </div>
        </section>

        {/* 6 · DIFERENCIAÇÃO ESTRUTURAL */}
        <section className="border-y bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className="font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
                {PITCH.differentiation.title}
              </h2>
              <p className="mt-3 text-lg text-muted-foreground">
                {PITCH.differentiation.subtitle}
              </p>
            </div>

            <div className="mt-10 grid gap-6 sm:grid-cols-2">
              <div className="rounded-md border bg-background p-6">
                <h3 className="font-heading text-lg font-bold text-foreground">
                  {PITCH.differentiation.genericTitle}
                </h3>
                <ul className="mt-5 space-y-3 text-base text-muted-foreground">
                  {PITCH.differentiation.generic.map((i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        <X className="h-3 w-3" aria-hidden />
                      </span>
                      <span>{i}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-md border border-accent/40 bg-accent/5 p-6 shadow-sm">
                <h3 className="font-heading text-lg font-bold text-foreground">
                  {PITCH.differentiation.jurismindTitle}
                </h3>
                <ul className="mt-5 space-y-3 text-base text-foreground">
                  {PITCH.differentiation.jurismind.map((i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent-foreground dark:text-accent">
                        <Check className="h-3 w-3" aria-hidden />
                      </span>
                      <span>{i}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 7 · PLATAFORMA */}
        <section id="plataforma" className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <h2 className="text-center font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
            {PITCH.platform.title}
          </h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {LAYERS.map((l) => (
              <div key={l.t} className="rounded-md border bg-card p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <l.icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-heading text-lg font-bold text-foreground">{l.t}</h3>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">{l.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 8 · GOVERNANÇA E CONFIANÇA */}
        <section className="border-t bg-card">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <div className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center">
              <div>
                <h2 className="font-heading text-[1.85rem] font-normal tracking-tight text-foreground md:text-4xl">
                  {PITCH.governance.title}
                </h2>
                <p className="mt-4 text-lg text-muted-foreground">
                  {PITCH.governance.subtitle}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {GOVERNANCE.map((i) => (
                  <div
                    key={i.t}
                    className="flex items-center gap-3 rounded-md border bg-background p-4 text-base font-medium text-foreground"
                  >
                    <i.icon
                      className="h-4 w-4 shrink-0 text-accent-foreground/90 dark:text-accent"
                      aria-hidden
                    />
                    {i.t}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 9 · TESTE GRATUITO / CONTINUIDADE */}
        <section className="bg-brand-navy text-brand-on-navy">
          <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16 text-center">
            {user ? (
              <>
                <h2 className="font-heading text-[1.85rem] font-normal tracking-tight md:text-4xl">
                  {PITCH.cta.authenticatedTitle}
                </h2>
                <p className="mx-auto mt-4 max-w-2xl text-brand-on-navy/85">
                  {PITCH.cta.authenticatedSubtitle}
                </p>
                <div className="mt-8 flex flex-col items-center gap-3 lg:flex-row lg:flex-nowrap lg:justify-center [&>*]:w-full lg:[&>*]:w-auto">
                  <OpenDashboardButton className="bg-card text-foreground hover:bg-muted" />
                  <DeckDownloadButton className="border-brand-on-navy/35 bg-transparent text-brand-on-navy hover:bg-brand-on-navy/10" />
                </div>
              </>
            ) : (
              <>
                <h2 className="font-heading text-[1.85rem] font-normal tracking-tight md:text-4xl">
                  {PITCH.cta.title}
                </h2>
                <p className="mx-auto mt-4 max-w-2xl text-brand-on-navy/85">
                  {PITCH.cta.subtitle}
                </p>
                <div className="mt-8 flex flex-col items-center gap-3 lg:flex-row lg:flex-nowrap lg:justify-center [&>*]:w-full lg:[&>*]:w-auto">
                  <TrialSignupButton
                    className="bg-card text-foreground hover:bg-muted"
                    label={PITCH.cta.button}
                  />
                  <DeckDownloadButton className="border-brand-on-navy/35 bg-transparent text-brand-on-navy hover:bg-brand-on-navy/10" />
                </div>
                <p className="mt-4 text-base text-brand-on-navy/85">
                  Já possui uma conta?{" "}
                  <Link to="/entrar" className="font-medium underline underline-offset-4">
                    Entrar
                  </Link>
                </p>
                <p className="mt-5 text-base text-brand-on-navy/85">
                  {PITCH.cta.note}
                </p>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <div className="flex items-center gap-2">
              <JurisMindMark size={26} context={JURISMIND_CONTEXT.inlineLight} />
              <span className="font-sans text-base font-semibold text-foreground">JurisMind AI</span>
            </div>
            <p className="mt-3 text-base text-muted-foreground">
              {PITCH.footer.about}
            </p>
            <p className="mt-3 text-base text-muted-foreground">{PITCH.footer.company}</p>
            <a href="https://www.b2bconsulting.com.br/tecnologia" className="mt-3 inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline">Tecnologia na B2B Consulting <span aria-hidden="true">↗</span></a>
          </div>

          <nav className="text-base">
            <p className="font-sans font-semibold text-foreground">Plataforma</p>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              {user ? (
                <>
                  <li>
                    <Link to="/painel" className="whitespace-nowrap hover:text-foreground">
                      Abrir painel
                    </Link>
                  </li>
                  <li>
                    <Link to="/configuracoes" className="whitespace-nowrap hover:text-foreground">
                      Minha conta
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link to="/entrar" className="whitespace-nowrap hover:text-foreground">
                      Entrar
                    </Link>
                  </li>
                  <li>
                    <Link to="/entrar" className="whitespace-nowrap hover:text-foreground">
                      Acesso por convite
                    </Link>
                  </li>
                </>
              )}
              <li>
                <a href="#fluxo" className="whitespace-nowrap hover:text-foreground">
                  Fluxo do caso
                </a>
              </li>
              <li>
                <a href="#entregas" className="whitespace-nowrap hover:text-foreground">
                  Entregas
                </a>
              </li>
            </ul>
          </nav>

          <div className="text-base">
            <p className="font-sans font-semibold text-foreground">Institucional</p>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              <li>
                <Link to="/guia/automatizar-peticoes-juridicas-ia" className="whitespace-nowrap hover:text-foreground">
                  Como automatizar petições jurídicas com IA
                </Link>
              </li>
              <li>
                <Link to="/privacidade" className="whitespace-nowrap hover:text-foreground">
                  Política de privacidade
                </Link>
              </li>
              <li>
                <Link to="/termos" className="whitespace-nowrap hover:text-foreground">
                  Termos de uso
                </Link>
              </li>
              <li>
                <a href="mailto:contato@b2bconsulting.com.br" className="whitespace-nowrap hover:text-foreground">
                  contato@b2bconsulting.com.br
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-5 text-sm text-muted-foreground">
            © {new Date().getFullYear()} B2B Consulting · JurisMind AI
          </div>
        </div>
      </footer>
    </div>
  );
}
