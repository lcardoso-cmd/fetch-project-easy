import { JurisMindMark, JURISMIND_CONTEXT } from "@/components/brand/jurismind-mark";
import { useState, useRef } from "react";
import { DEMO_CASES } from "@/lib/marketing/pitch-content";

function Reply({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>;
}

export function ProcessAgentDemo({ onAnalysis }: { onAnalysis: () => void }) {
  const [selected, setSelected] = useState(0);
  const [positions, setPositions] = useState(() => DEMO_CASES.map(() => 0));
  const [source, setSource] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = DEMO_CASES[selected];
  const pos = positions[selected];
  const [question, answer] = current.turns[pos];
  const next = current.turns[pos + 1];
  const [name, page, caption, ...entries] = current.sources[source];
  function changePosition(step: number) {
    setPositions((old) => old.map((v, i) => (i === selected ? step : v)));
  }
  function choose(i: number) {
    setSource(0);
    setSelected(i);
  }
  return (
    <>
      <div className="dialogue" id="demo">
        <div className="demohead">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20" />
          </svg>
          <b>Agente do processo</b>
          <small>Simulação guiada</small>
        </div>
        <div className="pick" role="group" aria-label="Escolha um processo fictício">
          {DEMO_CASES.map((c, i) => (
            <button type="button" key={c.title} aria-pressed={selected === i} onClick={() => choose(i)}>
              {c.title}
            </button>
          ))}
        </div>
        <div className="talkbox">
          <div aria-live="polite" aria-atomic="true">
            {pos > 0 && (
              <details className="earlier" key={selected + "-" + pos}>
                <summary>Ver conversa anterior</summary>
                {current.turns.slice(0, pos).map(([q, a]) => (
                  <div key={q}>
                    <b>{q}</b>
                    <p>
                      <Reply text={a} />
                    </p>
                  </div>
                ))}
              </details>
            )}
            <p className="query">{question}</p>
            <div className="agentline">
              <JurisMindMark size={23} context={JURISMIND_CONTEXT.chat} />
              JurisMind
            </div>
            <p className="answer">
              <Reply text={answer} />
            </p>
            <div className="cites">
              {current.sources.map(([label, p], i) => (
                <button
                  key={label}
                  aria-haspopup="dialog"
                  type="button"
                  onClick={() => {
                    setSource(i);
                    dialog.current?.showModal();
                  }}
                >
                  {label} · p. {p}
                </button>
              ))}
            </div>
          </div>
          <div className="turnbar">
            <span>{next ? "Continue a conversa" : "Aplicação prática"}</span>
            {pos > 0 && (
              <button id="again" type="button" onClick={() => changePosition(0)}>
                Reiniciar
              </button>
            )}
          </div>
          {next ? (
            <button id="nextQ" type="button" onClick={() => changePosition(pos + 1)}>
              {next[0]}
            </button>
          ) : selected === 0 ? (
            <a id="nextQ" href="#caso" onClick={onAnalysis}>
              Ver a análise por mês
            </a>
          ) : (
            <button type="button" id="nextQ" onClick={() => choose(0)}>
              Explorar a reclamação trabalhista
            </button>
          )}
        </div>
      </div>
      <dialog
        ref={dialog}
        id="documento"
        aria-labelledby="papername"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          const { clientX: x, clientY: y } = event;
          if (x < box.left || x > box.right || y < box.top || y > box.bottom) event.currentTarget.close();
        }}
      >
        <div className="row spread">
          <span className="hint">Documento fictício</span>
          <button
            id="exit"
            type="button"
            aria-label="Fechar documento"
            onClick={() => dialog.current?.close()}
          >
            Fechar
          </button>
        </div>
        <div id="excerpt">
          <p className="eyebrow">{current.title}</p>
          <h3 id="papername">
            {name} · p. {page}
          </h3>
          <p>{caption}</p>
          <table aria-label={caption}>
            <tbody>
              {entries.map((line) => {
                const [label, value] = line.split("|");
                return (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{value}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </dialog>
    </>
  );
}
