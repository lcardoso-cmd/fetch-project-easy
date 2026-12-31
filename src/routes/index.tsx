import { JurisMindLogo } from "@/components/brand/jurismind-mark";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { OfficeInvite } from "@/components/marketing/office-invite";
import { ProcessAgentDemo } from "@/components/marketing/process-agent-demo";
import { OFFICE, PITCH, DEMO_PANELS } from "@/lib/marketing/pitch-content";
import { useAuth } from "@/hooks/use-auth";
import officeCss from "@/components/marketing/office.css?url";
import socialImage from "@/assets/jurismind-case-agent-og.jpg.asset.json";

const SITE = "https://jurismind.b2bconsulting.com.br/";
const OG_IMAGE = `https://jurismind.b2bconsulting.com.br${socialImage.url}`;
const TITLE = "JurisMind AI | Converse com o seu processo | Um agente de IA para cada caso";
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
      {
        property: "og:image:alt",
        content: "JurisMind AI — transforme cada caso em um agente de IA que trabalha para você",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [
      { rel: "canonical", href: SITE },
      { rel: "stylesheet", href: officeCss },
    ],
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

function Brand() {
  return (
    <a href="#inicio" className="logo">
      <JurisMindLogo height={40} />
    </a>
  );
}
const analysisSteps = [
  <>
    <h3>Conferência de horas extras</h3>
    <p className="hint">Janeiro a março de 2024 · Cartões de ponto e recibos</p>
    <table aria-label="Horas extras registradas e pagas">
      <thead>
        <tr>
          <th>Mês</th>
          <th>Cartões</th>
          <th>Recibos</th>
          <th>Diferença</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Janeiro</td>
          <td>22h30</td>
          <td>8h00</td>
          <td>14h30</td>
        </tr>
        <tr>
          <td>Fevereiro</td>
          <td>18h20</td>
          <td>6h00</td>
          <td>12h20</td>
        </tr>
        <tr>
          <td>Março</td>
          <td>26h40</td>
          <td>6h00</td>
          <td>20h40</td>
        </tr>
        <tr>
          <td>Total</td>
          <td>67h30</td>
          <td>20h00</td>
          <td>47h30</td>
        </tr>
      </tbody>
    </table>
    <p className="callout">
      <b>47h30 a conferir.</b> Ainda é preciso verificar o banco de horas e os recibos posteriores.
    </p>
  </>,
  <>
    <h3>Conferir banco de horas</h3>
    <p className="hint">Agenda da equipe · Hoje, às 11h30</p>
    <p>
      <b>Responsável</b>
      <br />
      Bruno Reis
    </p>
    <p>
      Verificar se houve compensação das horas entre janeiro e março. Conferir também os recibos dos meses
      seguintes e indicar quais registros explicam a diferença.
    </p>
    <p className="callout">Tarefa pendente de conferência na reclamação trabalhista.</p>
  </>,
  <>
    <h3>Horas extras</h3>
    <p className="hint">Trecho da minuta · Em revisão</p>
    <p>
      Os cartões de ponto de janeiro a março de 2024 registram 67 horas e 30 minutos de trabalho
      extraordinário. Os recibos do mesmo período indicam o pagamento de 20 horas.
    </p>
    <p>
      A diferença de 47 horas e 30 minutos depende da conferência de eventuais compensações e pagamentos
      em meses posteriores.
    </p>
    <p className="callout">
      <b>Revisão do advogado</b>
      <br />
      Atualizar o texto após a conferência dos documentos complementares.
    </p>
  </>,
  <>
    <h3>Reunião com o cliente</h3>
    <p className="hint">Resumo para apresentação · Horas extras</p>
    <p>
      <b>O que os documentos mostram?</b>
      <br />
      Há 47h30 de diferença entre as horas extras registradas e as pagas no trimestre.
    </p>
    <p>
      <b>Quais documentos faltam?</b>
      <br />
      Extratos do banco de horas e recibos posteriores a março de 2024.
    </p>
    <p className="callout">
      <b>Próximo passo</b>
      <br />
      Confirmar com o cliente quem enviará os documentos e em que data.
    </p>
  </>,
];

function LandingPage() {
  const { user, isLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [step, setStep] = useState(0);
  const [area, setArea] = useState(0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const panel = DEMO_PANELS[area];
  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash;
      if (hash === "#convite" && !user && !isLoading) setOpen(true);
      const legacy: Record<string, string> = {
        "#fluxo": "inicio",
        "#entregas": "demo",
        "#inteligencia": "rag",
        "#jurisprudencia": "plataforma",
      };
      if (legacy[hash]) document.getElementById(legacy[hash])?.scrollIntoView();
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [user, isLoading]);
  useEffect(() => {
    if (!menu) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        menuButton.current?.focus();
      }
    };
    const close = (e: MouseEvent) => {
      if (!menuButton.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("click", close);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("click", close);
    };
  }, [menu]);
  const access = user ? (
    <Link to="/painel" className="btn">
      Abrir meu painel
    </Link>
  ) : (
    <button className="btn" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      Solicitar convite
    </button>
  );
  return (
    <div className="jm-home" id="inicio">
      <header>
        <div className="wrap row spread">
          <Brand />
          <nav id="navigation" className={menu ? "open" : ""} aria-label="Navegação principal">
            <a href="#demo">Demonstração</a>
            <a href="#rag">Como funciona</a>
            <a href="#plataforma">Escritório</a>
            <a href="#duvidas">Dúvidas</a>
          </nav>
          <div className="actions">
            <ThemeToggle />
            {user ? <Link to="/painel">Painel</Link> : <Link to="/entrar">Entrar</Link>}
            {!user && access}
            <button
              type="button"
              ref={menuButton}
              className="mobile"
              aria-label="Menu"
              aria-expanded={menu}
              aria-controls="navigation"
              onClick={() => setMenu((v) => !v)}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 6h18M3 12h18M3 18h18" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="first" id="agente">
          <div className="wrap opening">
            <div className="pitch">
              <p className="eyebrow">{OFFICE.label}</p>
              <h1>
                Converse com <span>o seu processo.</span>
              </h1>
              <p className="lead">
                <strong>{PITCH.hero.lead}</strong> {PITCH.hero.detail}
              </p>
              <div className="row">
                {access}
                <a className="link" href="#rag">
                  Como funciona o RAG?
                </a>
              </div>
            </div>
            <ProcessAgentDemo onAnalysis={() => setStep(0)} />
          </div>
          <p className="legend">
            Casos e documentos fictícios. Troque de processo, abra as páginas citadas ou faça a próxima
            pergunta.
          </p>
        </section>

        <section className="method" id="rag">
          <div className="wrap">
            <div>
              <p className="eyebrow">A inteligência de cada processo</p>
              <h2>Como o agente encontra a resposta nos autos?</h2>
            </div>
            <div>
              <p>
                O JurisMind organiza os documentos de cada processo para consulta. Quando você pergunta
                sobre um pagamento, por exemplo, o agente procura os trechos relevantes pelo texto e pelo
                sentido da pergunta.
              </p>
              <p>
                Ele pode relacionar o valor previsto no contrato ao que aparece no comprovante. Você abre
                as páginas citadas e confere o que os documentos demonstram e o que ainda falta apurar.
              </p>
              <p className="tech">
                <b>É assim que funciona o RAG</b> <span lang="en">(Retrieval-Augmented Generation)</span>.
                O agente recupera os trechos do processo e os usa para formular a resposta.
              </p>
            </div>
          </div>
        </section>
        <section id="caso" className="wrap space split">
          <div>
            <p className="eyebrow">Da análise à prática</p>
            <h2>O que fazer com as 47h30 de diferença?</h2>
            <p className="bodycopy">
              Na reclamação trabalhista, você pode pedir ao agente que organize a diferença mês a mês. A
              partir dessa análise, a equipe distribui a conferência, revisa a minuta e prepara a reunião
              com o cliente.
            </p>
            <div className="casebtns" role="group" aria-label="Etapas do caso">
              <button type="button" aria-pressed={step === 0} onClick={() => setStep(0)}>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M3 4h18v16H3zM3 9h18M3 15h18M10 9v11" />
                </svg>
                Conferir valores
              </button>
              <button type="button" aria-pressed={step === 1} onClick={() => setStep(1)}>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M20 12v8H4V4h11M9 10l3 3 9-9" />
                </svg>
                Atribuir tarefa
              </button>
              <button type="button" aria-pressed={step === 2} onClick={() => setStep(2)}>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M5 3h9l5 5v13H5ZM14 3v6h5M8 13h8m-8 4h6" />
                </svg>
                Revisar minuta
              </button>
              <button type="button" aria-pressed={step === 3} onClick={() => setStep(3)}>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M2 4h20v13H2zM12 17v4m-4 0h8M6 13l4-4 3 2 5-4" />
                </svg>
                Preparar reunião
              </button>
            </div>
          </div>
          <div className="sheet">
            <div className="row sheetTop">
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20" />
              </svg>
              Reclamação trabalhista<small>Caso fictício</small>
            </div>
            <div id="casecontent" className="paper" aria-live="polite">
              {analysisSteps[step]}
            </div>
          </div>
        </section>
        <section id="plataforma" aria-label="Demonstração interativa do escritório">
          <div className="shell">
            <div className="officeOpening">
              <p className="eyebrow">O escritório</p>
              <h2>
                Uma conversa por processo. <br />
                Uma visão de toda a equipe.
              </h2>
              <p className="bodycopy">
                No painel, acompanhe as tarefas de cada caso, as propostas de honorários e as publicações
                que o Radar localiza pela OAB.
              </p>
            </div>
            <div className="screen">
              <aside>
                <div className="row office">
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M3 21h18M5 21V3h11v18M16 9h4v12M8 7h1m3 0h1M8 11h1m3 0h1M8 15h1m3 0h1M10 21v-3h2v3" />
                  </svg>
                  Meu escritório
                </div>
                <div className="tabs" role="group" aria-label="Áreas do escritório">
                  <button type="button" aria-pressed={area === 0} onClick={() => setArea(0)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
                    </svg>
                    Painel
                  </button>
                  <button type="button" aria-pressed={area === 1} onClick={() => setArea(1)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M5 3h9l5 5v13H5ZM14 3v6h5M8 13h8m-8 4h6" />
                    </svg>
                    Propostas
                  </button>
                  <button type="button" aria-pressed={area === 2} onClick={() => setArea(2)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20" />
                    </svg>
                    Casos
                  </button>
                  <button type="button" aria-pressed={area === 3} onClick={() => setArea(3)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M12 12 21 3M20 8a9 9 0 1 1-4-4M17 12a5 5 0 1 1-5-5M12 12h.1" />
                    </svg>
                    Radar
                  </button>
                  <button type="button" aria-pressed={area === 4} onClick={() => setArea(4)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M3 5h18v16H3zM3 10h18M7 3v4m10-4v4M7 14h1m4 0h1m4 0h.1M7 17h1m4 0h1" />
                    </svg>
                    Agenda
                  </button>
                  <button type="button" aria-pressed={area === 5} onClick={() => setArea(5)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M4 21v-2q0-5 6-5t6 5v2M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 3 0 7M18 14q4 1 4 7" />
                    </svg>
                    Equipe
                  </button>
                </div>
              </aside>
              <div className="board">
                <div className="row spread">
                  <h3 id="boardTitle">{panel.title}</h3>
                  <span className="hint">Dados fictícios</span>
                </div>
                <div className="panel" id="results" aria-live="polite">
                  {panel.description ? (
                    <p>{panel.description}</p>
                  ) : (
                    <div className="metrics">
                      <div className="metric">
                        <strong>3</strong>
                        <span>Propostas abertas</span>
                      </div>
                      <div className="metric">
                        <strong>12</strong>
                        <span>Casos ativos</span>
                      </div>
                      <div className="metric">
                        <strong>2</strong>
                        <span>Publicações no Radar</span>
                      </div>
                      <div className="metric">
                        <strong>3</strong>
                        <span>Itens na agenda</span>
                      </div>
                    </div>
                  )}
                  <div className="gridrow thead">
                    {panel.headers.map((label) => (
                      <span key={label}>{label}</span>
                    ))}
                  </div>
                  {panel.rows.map(([item, descr, initials, owner, status]) => (
                    <div className="gridrow" key={item}>
                      <span>
                        <b>{item}</b>
                        <small>{descr}</small>
                      </span>
                      <span className="assignee">
                        {initials && (
                          <span className="initial" aria-hidden="true">
                            {initials}
                          </span>
                        )}
                        {owner}
                      </span>
                      <span>
                        {status === "Ver análise" ? (
                          <a className="act" href="#caso" onClick={() => setStep(0)}>
                            {status}
                          </a>
                        ) : (
                          status
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="caption">Selecione uma área do painel para explorar a rotina do escritório.</p>
          </div>
        </section>
        <section id="gestao" className="manage space">
          <div className="wrap">
            <p className="eyebrow">Gestão do escritório</p>
            <h2>O que os sócios precisam acompanhar</h2>
            <div className="fields">
              <article>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M5 3h9l5 5v13H5ZM14 3v6h5M8 13h8m-8 4h6" />
                </svg>
                <h3>Clientes e honorários</h3>
                <p>
                  Registre oportunidades, prepare propostas de honorários e confira qual versão o cliente
                  recebeu antes de retomar a negociação.
                </p>
              </article>
              <article>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M4 21v-2q0-5 6-5t6 5v2M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 3 0 7M18 14q4 1 4 7" />
                </svg>
                <h3>Responsáveis e acessos</h3>
                <p>
                  Defina quem pode consultar cada caso. Distribua as tarefas entre os profissionais e
                  acompanhe os prazos na agenda da equipe.
                </p>
              </article>
              <article>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8" />
                </svg>
                <h3>Uso e custo da IA</h3>
                <p>
                  Consulte o consumo por usuário e compare o custo estimado com o orçamento mensal do
                  escritório.
                </p>
              </article>
            </div>
          </div>
        </section>
        <section className="wrap communicate">
          <div>
            <p className="eyebrow">Comunicação e marketing</p>
            <h2>O que o escritório tem a dizer aos clientes?</h2>
            <p style={{ marginTop: 18 }}>
              Prepare uma apresentação para uma reunião ou transforme uma dúvida recorrente em pauta para
              os canais do escritório. A equipe revisa o texto e decide o que publicar.
            </p>
          </div>
          <article className="example">
            <span className="hint">Exemplo de pauta para o informativo</span>
            <h3>Como conferir o pagamento de horas extras?</h3>
            <p>
              O cartão de ponto mostra as horas registradas. O recibo indica o que foi pago. Se os totais
              divergem, vale conferir no extrato do banco de horas se houve compensação no período.
            </p>
          </article>
        </section>
        <section className="wrap space split faq" id="duvidas">
          <div>
            <p className="eyebrow">Dúvidas frequentes</p>
            <h2>Antes de começar</h2>
            <a id="guia" className="link" href="/guia/automatizar-peticoes-juridicas-ia">
              Guia de elaboração de peças com IA
            </a>
          </div>
          <div>
            {OFFICE.faq.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="invite" id="convite">
          <div className="wrap">
            <h2>{user ? PITCH.cta.authenticatedTitle : "Converse com os seus processos."}</h2>
            <p>
              {user
                ? PITCH.cta.authenticatedSubtitle
                : "Solicite um convite com seu nome e e-mail profissional. O pedido não gera cobrança nem exige o envio de processos."}
            </p>
            {access}
            {!user && (
              <small>
                Já tem acesso?{" "}
                <Link to="/entrar">
                  <b>Entrar no JurisMind</b>
                </Link>
              </small>
            )}
          </div>
        </section>
      </main>
      <footer className="wrap">
        <div className="row spread">
          <div>
            <Brand />
            <p>
              <a href="https://www.b2bconsulting.com.br/tecnologia">Tecnologia da B2B Consulting</a>
            </p>
          </div>
          <div className="row">
            <a href="mailto:contato@b2bconsulting.com.br">contato@b2bconsulting.com.br</a>
            <a href="/privacidade">Privacidade</a>
            <a href="/termos">Termos de uso</a>
          </div>
        </div>
      </footer>
      {!user && <OfficeInvite open={open} onOpenChange={setOpen} />}
    </div>
  );
}
