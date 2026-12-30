import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowDown, BookOpen, CalendarClock, ChartNoAxesCombined, FileSearch, Files, Megaphone, Plus, Radar } from "lucide-react";
import { JurisMindMark, JURISMIND_CONTEXT } from "@/components/brand/jurismind-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { DeckDownloadButton } from "@/components/marketing/deck-download-button";
import { OfficeInvite } from "@/components/marketing/office-invite";
import { OfficeDemo } from "@/components/marketing/office-demo";
import { OFFICE, PITCH } from "@/lib/marketing/pitch-content";
import { useAuth } from "@/hooks/use-auth";
import officeCss from "@/components/marketing/office.css?url";
import socialImage from "@/assets/jurismind-case-agent-og.jpg.asset.json";

const SITE = "https://jurismind.b2bconsulting.com.br/";
const OG_IMAGE = `https://jurismind.b2bconsulting.com.br${socialImage.url}`;
const TITLE = "JurisMind AI | IA para escritórios de advocacia | B2B Consulting";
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
    links: [{ rel: "canonical", href: SITE }, { rel: "stylesheet", href: officeCss }],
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


const icons = [Radar, FileSearch, CalendarClock, Files, Megaphone, ChartNoAxesCombined];
function Brand() {
  return <Link to="/" aria-label="JurisMind AI" className="of-brand">
    <JurisMindMark size={32} context={JURISMIND_CONTEXT.header} />
    <span>JurisMind AI</span>
  </Link>;
}

function LandingPage() {
  const { user, isLoading } = useAuth();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!isLoading && !user && window.location.hash === "#convite") setOpen(true);
  }, [isLoading, user]);
  const action = (short = false) => user
    ? <Link className="office-action" to="/painel">{short ? "Painel" : "Abrir meu painel"}<ArrowRight size={18}/></Link>
    : <button type="button" aria-haspopup="dialog" className="office-action" onClick={() => setOpen(true)}>
      {short ? "Experimentar" : PITCH.cta.button}<ArrowRight size={18} aria-hidden/>
    </button>;
  return (
    <div className="office-page">
      <header className="of-nav">
        <div className="of-wrap">
          <Brand />
          <nav aria-label="Página inicial">
            <a href="#entregas">Demonstração</a>
            <a href="#plataforma">Funcionalidades</a>
            <a href="#duvidas">Dúvidas</a>
          </nav>
          <div className="of-access">
            <span className="of-theme"><ThemeToggle /></span>
            {!user && <Link to="/entrar">Entrar</Link>}
            {action(true)}
          </div>
        </div>
      </header>
      <main>
        <section className="of-wrap of-hero" id="fluxo">
          <div>
            <p className="of-kicker">{OFFICE.label}</p>
            <h1>{PITCH.hero.title}</h1>
            <p className="of-lead">{PITCH.hero.subtitle}</p>
            <div className="of-actions">
              {action()}
              <a href="#plataforma" className="of-demo-link">Ver recursos <ArrowDown size={16}/></a>
            </div>
            {!user && <p className="of-note">{PITCH.cta.note}</p>}
          </div>
          <OfficeDemo />
        </section>
        <section id="plataforma" className="of-work">
          <div className="of-wrap">
            <p className="of-kicker">O dia a dia do escritório</p>
            <h2>Da proposta de honorários ao acompanhamento do processo.</h2>
            <div className="of-grid">
              {OFFICE.work.map(([title, text], i) => {
                const Icon = icons[i];
                return <article key={title} id={i === 1 ? "inteligencia" : i === 0 ? "jurisprudencia" : undefined}>
                  <Icon aria-hidden size={25} strokeWidth={1.55} />
                  <h3>{title}</h3><p>{text}</p>
                </article>;
              })}
            </div>
            <div className="of-links" id="guia">
              <Link to="/guia/automatizar-peticoes-juridicas-ia"><BookOpen size={18}/>{PITCH.guideHighlight.title}<ArrowRight size={17}/></Link>
              <DeckDownloadButton size="default" variant="ghost" />
            </div>
          </div>
        </section>
        <section className="of-wrap of-faq" id="duvidas">
          <div><p className="of-kicker">Antes de começar</p><h2>Dúvidas frequentes</h2></div>
          <div>{OFFICE.faq.map(([q,a]) => <details key={q}>
            <summary>{q}<Plus size={20} aria-hidden/></summary>
            <p>{a}</p>
          </details>)}</div>
        </section>
        <section className="of-end" id="convite">
          <div className="of-wrap">
            <div>
              <h2>{user ? PITCH.cta.authenticatedTitle : PITCH.cta.title}</h2>
              <p>{user ? PITCH.cta.authenticatedSubtitle : "Solicite o convite com seu nome e e-mail profissional."}</p>
            </div>
            {action()}
          </div>
        </section>
      </main>
      <footer className="of-wrap">
        <div><Brand/><a href="https://www.b2bconsulting.com.br/tecnologia">Tecnologia da B2B Consulting ↗</a></div>
        <div>
          <a href={"mailto:" + PITCH.brand.contact}>{PITCH.brand.contact}</a>
          <Link to="/privacidade">Privacidade</Link>
          <Link to="/termos">Termos de uso</Link>
          <span className="of-foot-theme"><ThemeToggle /></span>
        </div>
      </footer>
      {!user && <OfficeInvite open={open} onOpenChange={setOpen} />}
    </div>
  );
}
