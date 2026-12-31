import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { inspectFile, shareBoard } from "@/lib/analysis/board.functions";
import {
  duplicate,
  literalEvidenceChecks,
  related,
  type Doc,
  type Book,
  type Source,
  type Action,
  type RecordItem,
} from "@/lib/analysis/core";
import { Evidence, errorText } from "./analysis-editor";
import { toast } from "sonner";
type Write = (a: Action) => Promise<boolean>;
export function Inspection({
  caseId,
  book,
  d,
  docs,
  edit,
  write,
  create,
  ask,
}: {
  caseId: string;
  book: Book;
  d: Doc;
  docs: Doc[];
  edit: boolean;
  write: Write;
  create: (s: Source) => void;
  ask: (p: string, ids: string[]) => void;
}) {
  const [start, page] = useState(0),
    [reason, reasonSet] = useState(""),
    [include, pick] = useState<string[]>([]),
    [exclude, skip] = useState<string[]>([]);
  const report = useQuery({
    queryKey: ["analysis-index", caseId, d.id, d.version, book.revision, start],
    queryFn: () => inspectFile({ data: { caseId, document: d.id, start } }),
    retry: 1,
    staleTime: 300000,
  });
  if (report.isError)
    return (
      <p role="alert">
        {errorText(report.error)} <button onClick={() => report.refetch()}>Tentar novamente</button>
      </p>
    );
  const r = report.data;
  if (!r) return <p role="status">Conferindo o índice…</p>;
  if (d.version !== r.version || book.revision !== r.revision)
    return <p>O acervo mudou. Atualize a análise.</p>;
  const matches = book.items.filter((t) => r.hits.some((v) => v.id === t.id));
  const affected = Array.from(
    related(book.items, [
      ...matches.map((m) => m.id).filter((k) => !exclude.includes(k)),
      ...include,
    ]),
  );
  const dup = duplicate(d, docs);
  return (
    <div className="ja-box">
      <h3>{d.name}</h3>
      <p>
        {r.count} de {d.count} trechos neste recorte · {r.pages} páginas com referência no índice
        {d.pages ? " de " + d.pages : ""}.
      </p>
      {dup && (
        <p className="ja-warn">
          Conteúdo idêntico a {dup.name}. Verifique duplicidade antes de usar.
        </p>
      )}
      {r.covered && (
        <details>
          <summary>Páginas com trechos indexados</summary>
          {r.covered}
        </details>
      )}
      {r.missing && <p className="ja-warn">Sem referência no índice · {r.missing}</p>}
      <small>
        A presença de um trecho não garante leitura integral da página. A triagem compara termos e
        vínculos. Confirme a relevância no original.
      </small>
      {start > 0 && (
        <button onClick={() => page(Math.max(0, start - 2000))}>Recorte anterior</button>
      )}
      {r.more && (
        <button
          onClick={() => {
            pick(affected);
            page(start + r.count);
          }}
        >
          Próximos trechos
        </button>
      )}
      <h4>Possíveis impactos · {affected.length}</h4>
      {!matches.length && (
        <p>Sem coincidências suficientes neste recorte. Verifique se há relações adicionais.</p>
      )}
      {book.items.length > 0 && (
        <div>
          {[...matches, ...book.items.filter((t) => !matches.includes(t))].map((t) => {
            const hit = r.hits.find((v) => v.id === t.id);
            return (
              <label key={t.id} className="ja-check">
                <input
                  type="checkbox"
                  disabled={hit?.linked}
                  checked={affected.includes(t.id)}
                  onChange={(e) => {
                    pick(e.target.checked ? [...include, t.id] : include.filter((v) => v !== t.id));
                    skip(e.target.checked ? exclude.filter((v) => v !== t.id) : [...exclude, t.id]);
                  }}
                />
                <span>
                  {t.title}
                  <small>
                    {hit?.linked
                      ? "Fonte vinculada"
                      : hit?.terms.join(" · ") || "Conferência manual ou dependência"}
                  </small>
                </span>
              </label>
            );
          })}
        </div>
      )}
      <button
        onClick={() =>
          ask(
            "Compare o arquivo " +
              d.name +
              " com as demais fontes do processo. Verifique duplicidade, datas, efeitos sobre valores e quais conclusões precisam de revisão. Apresente evidências favoráveis e contrárias com páginas. Não altere nada. Pontos sob exame: " +
              book.items
                .filter((t) => affected.includes(t.id))
                .map((t) => t.title)
                .join(" | ")
                .slice(0, 1600),
            [],
          )
        }
      >
        Comparar no agente do processo
      </button>
      {r.clues.length > 0 && (
        <details>
          <summary>Trechos para examinar ({r.clues.length})</summary>
          {r.clues.map((s) => (
            <div key={s.id}>
              <Evidence s={s} />
              {edit && <button onClick={() => create(s)}>Registrar na matriz</button>}
            </div>
          ))}
        </details>
      )}
      {edit && book.seen[d.id] !== d.version && (
        <>
          <label>
            Decisão sobre a juntada
            <textarea
              value={reason}
              onChange={(e) => reasonSet(e.target.value)}
              placeholder="Indique o efeito ou o motivo para manter a análise."
              maxLength={5000}
            />
          </label>
          <button
            className="ja-main"
            disabled={reason.trim().length < 3 || r.more || !r.count}
            onClick={() =>
              write({ type: "ack", id: d.id, version: d.version, note: reason, affected })
            }
          >
            Concluir triagem e reabrir {affected.length} item(ns)
          </button>
        </>
      )}
    </div>
  );
}
export function LiteralEvidence({ i }: { i: RecordItem }) {
  const checks = literalEvidenceChecks(i);
  if (!checks.length) return null;
  return (
    <details className="ja-box">
      <summary>
        Conferência literal · {checks.filter((c) => c.status === "review").length} para conferir
      </summary>
      <small>
        Compara apenas valores R$ explícitos e datas nos trechos associados. Coincidência literal
        não comprova o contexto, período ou titularidade; totais calculados podem não constar
        literalmente.
      </small>
      <ul className="mt-2 space-y-2">
        {checks.map((c, index) => (
          <li key={index}>
            <b>
              {c.label} · {c.value}
            </b>
            <br />
            {c.status === "literal"
              ? `Localizado literalmente · ${c.locations.join(" | ")}`
              : "Requer conferência · literal não localizado nos trechos vinculados. Verifique a fonte ou o cálculo."}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Review({
  i,
  user,
  write,
  can,
}: {
  i: RecordItem;
  user: string;
  write: Write;
  can: boolean;
}) {
  const [note, set] = useState(""),
    [reveal, show] = useState(false);
  return (
    <div className="ja-box">
      <h4>
        {i.kind} · {i.title}
      </h4>
      {i.sources.map((s) => (
        <Evidence key={s.id} s={s} />
      ))}
      <LiteralEvidence i={i} />
      {i.review && (
        <p>
          {i.review.decision} · {i.review.note} · {new Date(i.review.at).toLocaleString("pt-BR")}
        </p>
      )}
      {i.author === user ? (
        <p>A segunda leitura cabe a outro integrante com permissão de edição.</p>
      ) : (
        can && (
          <>
            <label>
              Registre sua avaliação antes de comparar
              <textarea
                disabled={reveal}
                maxLength={5000}
                value={note}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            {!reveal ? (
              <button disabled={note.trim().length < 3} onClick={() => show(true)}>
                Comparar avaliações
              </button>
            ) : (
              <>
                <p>{i.position}</p>
                <p>{i.opposing}</p>
                <p>
                  <b>{i.finding}</b> · {i.conclusion || "Sem conclusão"}
                </p>
                <div className="ja-row">
                  <button
                    className="ja-main"
                    onClick={() => write({ type: "review", decision: "Aprovado", note, id: i.id })}
                  >
                    Aprovar
                  </button>
                  <button
                    onClick={() => write({ type: "review", decision: "Devolver", note, id: i.id })}
                  >
                    Devolver para ajuste
                  </button>
                  <button onClick={() => show(false)}>Editar avaliação</button>
                </div>
              </>
            )}
          </>
        )
      )}
    </div>
  );
}
export function ClientPanel({ caseId }: { caseId: string }) {
  const [label, setLabel] = useState(""),
    [message, setMessage] = useState(""),
    [days, setDays] = useState(7),
    [ok, approve] = useState(false),
    [link, setLink] = useState(""),
    [saving, setSaving] = useState(false);
  const grants = useQuery({
    queryKey: ["analysis-links", caseId],
    queryFn: () => shareBoard({ data: { caseId, operation: { kind: "list" } } }),
  });
  async function save(id?: string) {
    setSaving(true);
    try {
      const r = await shareBoard({
        data: {
          caseId,
          operation: id
            ? { kind: "revoke", id }
            : { kind: "issue", label, message, days, approved: true },
        },
      });
      setLink(r.token ? window.location.origin + "/acompanhamento#" + r.token : "");
      approve(false);
      await grants.refetch();
      toast.success(id ? "Acesso revogado" : "Acesso criado. Nenhuma mensagem foi enviada.");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    approve(false);
    setLink("");
  }, [message, label, days]);
  return (
    <div className="ja-form">
      <h3>Portal do cliente</h3>
      <p>
        Apenas o texto aprovado ficará visível. Quem receber o link poderá lê-lo até o vencimento ou
        revogação. Confira o destinatário antes de compartilhar.
      </p>
      <label>
        Destinatário para controle interno
        <input value={label} maxLength={100} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label>
        Comunicado ao cliente
        <textarea
          rows={6}
          maxLength={4000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Informe o andamento, o próximo passo e eventual documento necessário."
        />
      </label>
      <label>
        Validade
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[1, 3, 7, 15, 30].map((v) => (
            <option key={v} value={v}>
              {v} dia(s)
            </option>
          ))}
        </select>
      </label>
      <label className="ja-check">
        <input type="checkbox" checked={ok} onChange={(e) => approve(e.target.checked)} />
        Revisei o conteúdo e autorizo o acesso por link.
      </label>
      <button
        className="ja-main"
        disabled={!ok || saving || message.trim().length < 10 || label.trim().length < 2}
        onClick={() => save()}
      >
        Gerar link reservado
      </button>
      {link && (
        <div className="ja-row">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                toast.success("Link copiado");
              } catch {
                window.prompt("Copie o link", link);
              }
            }}
          >
            Copiar link
          </button>
          <a target="_blank" rel="noreferrer" href={link}>
            Conferir portal ↗
          </a>
          <a
            target="_blank"
            rel="noreferrer"
            href={
              "https://wa.me/?text=" +
              encodeURIComponent("Consulte a atualização reservada do escritório. " + link)
            }
          >
            Abrir no WhatsApp ↗
          </a>
        </div>
      )}
      <h4>Acessos emitidos</h4>
      {grants.isError && <p role="alert">Falha ao consultar acessos.</p>}
      {grants.data?.links.map((l) => (
        <div className="ja-row" key={l.id}>
          <span>
            {l.label} · {new Date(l.date).toLocaleString("pt-BR")} ·{" "}
            {Date.now() >= l.until
              ? "Expirado"
              : "até " + new Date(l.until).toLocaleDateString("pt-BR")}
          </span>
          <button
            disabled={saving}
            onClick={() => {
              if (confirm("Revogar este acesso?")) void save(l.id);
            }}
          >
            Revogar
          </button>
        </div>
      ))}
    </div>
  );
}
