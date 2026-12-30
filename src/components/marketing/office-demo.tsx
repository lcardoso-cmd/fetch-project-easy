import { useState } from "react";
import { ArrowLeft, ChevronRight, FileText, FolderOpen, ListChecks } from "lucide-react";
import { OFFICE } from "@/lib/marketing/pitch-content";

const demo = OFFICE.demo;

export function OfficeDemo() {
  const [view, setView] = useState(0);
  const [source, setSource] = useState<number | null>(null);
  const doc = source === null ? null : demo.sources[source];
  return (
    <div className="jm-example" id="entregas" role="region" aria-label="Demonstração interativa com dados fictícios">
      <div className="ex-top">
        <FolderOpen size={18} aria-hidden /><strong>{demo.title}</strong><span>Caso fictício</span>
      </div>
      <div className="ex-tabs" role="group" aria-label="Escolha uma etapa do exemplo">
        {["Análise", "Planilha", "Minuta", "Tarefa"].map((label, i) =>
          <button type="button" key={label} onClick={() => { setSource(null); setView(i); }}
            aria-pressed={view === i}>{label}</button>)}
      </div>
      <div className="ex-body" aria-live="polite">
        {doc ? <>
          <button className="ex-back" type="button" onClick={() => setSource(null)}><ArrowLeft size={16}/> Voltar à análise</button>
          <h3>{doc[0]}</h3>
          <p>{doc[1]} · 2024</p>
          <table><tbody>{demo.months.map((m,i) => <tr key={m}><th scope="row">{m}</th><td>{doc[i + 2]}</td></tr>)}</tbody></table>
        </> : view === 0 ? <>
          <h3>{demo.question}</h3>
          <p>{demo.summary}</p>
          <div className="ex-value"><div>{demo.caption}<small>{demo.period}</small></div><strong>{demo.gap}</strong></div>
          <div className="ex-sources">Conferir documentos</div>
          {demo.sources.map((s,i) => <button key={s[0]} type="button" className="ex-link" onClick={() => setSource(i)}>
            <FileText size={17} aria-hidden/>{s[0]}<strong>{s[5]}</strong><ChevronRight size={16} aria-hidden/>
          </button>)}
        </> : view === 1 ? <>
          <h3>Conferência de horas extras</h3><p>{demo.period}</p>
          <table>
            <thead><tr>{["Mês", "Ponto", "Pago", "Diferença"].map(l => <th key={l} scope="col">{l}</th>)}</tr></thead>
            <tbody>{demo.months.map((m,i) => <tr key={m}><th scope="row">{m}</th>
              {demo.sources.map(s => <td key={s[0]}>{s[i+2]}</td>)}<td>{demo.differences[i]}</td></tr>)}</tbody>
          </table>
        </> : view === 2 ? <>
          <div className="ex-sources">Minuta para revisão</div>
          <h3>Das horas extraordinárias</h3><p className="ex-writing">{demo.brief}</p>
          <button className="ex-back" onClick={() => setView(1)}>Conferir cálculo <ChevronRight size={16}/></button>
        </> : <>
          <div className="ex-sources">Tarefa vinculada ao caso</div>
          <h3>Revisar a diferença de {demo.gap}</h3>
          <p>{demo.task}</p>
          <div className="ex-value"><div>Equipe trabalhista<small>Antes de finalizar a peça</small></div><ListChecks size={28}/></div>
          <button className="ex-back" onClick={() => setView(2)}>Rever minuta <ChevronRight size={16}/></button>
        </>}
      </div>
    </div>
  );
}
