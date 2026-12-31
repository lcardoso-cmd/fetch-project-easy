import { useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  draft,
  checks,
  changed,
  brl,
  balance,
  duplicate,
  exposure,
  types,
  type Source,
  type Entry,
  type Action,
  type RecordItem,
} from "@/lib/analysis/core";
import { getBoard, changeBoard, verifyFinalBoardExport } from "@/lib/analysis/board.functions";
import { createTask } from "@/lib/tasks.functions";
import { issues, word, exportXlsx } from "@/lib/analysis/deliverables";
import { Editor, Evidence, errorText } from "./analysis-editor";
import { Inspection, Review, ClientPanel, LiteralEvidence } from "./analysis-panels";
import "./analysis.css";
type Props = {
  caseId: string;
  title: string;
  signal: string;
  ask: (prompt: string, ids: string[]) => void;
};
type Model = Awaited<ReturnType<typeof getBoard>>;
const screens = [
  "Matriz",
  "Juntadas",
  "Perícia",
  "Audiência",
  "Valores",
  "Revisão",
  "Entregas",
  "Cliente",
  "Histórico",
];
const workflows = [
  [
    "Confrontar peças",
    "Confronte cada pedido da inicial com defesa, réplica e dispositivo. Para cada ponto mostre alegação, prova e contraprova, datas, valor e lacuna. Cite o trecho e a página. Separe ausência de localização de ausência de manifestação.",
  ],
  [
    "Auditar laudo",
    "Localize laudo e quesitos por parte e número. Transcreva os trechos de resposta e confronte-os com as premissas, documentos e cálculos. Separe remissões, omissões, respostas parciais e divergências metodológicas. Proponha esclarecimentos específicos com fonte. Não invente valores.",
  ],
  [
    "Preparar audiência",
    "Organize fatos controvertidos por testemunha, trechos contraditórios, documento para confronto, página e pergunta objetiva. Distinga depoimentos dos argumentos das partes.",
  ],
  [
    "Analisar decisão",
    "Compare pedido por pedido com a fundamentação e o dispositivo, verifique referências e valores e liste o que exige revisão humana, com páginas.",
  ],
  [
    "Conferir contrato",
    "Compare cláusulas e aditivos por data de vigência. Relacione evento, obrigação, notificação, prova, impacto no cronograma e custo. Diferencie alegação e efeito comprovado.",
  ],
  [
    "Preparar comunicado",
    "Redija uma proposta de atualização ao cliente em linguagem simples, com último andamento confirmado, próxima providência e documentos necessários. Omita dados de terceiros, estratégia e notas internas. Não envie nada.",
  ],
];
export default function Board(props: Props) {
  const qc = useQueryClient(),
    key = ["case-analysis", props.caseId];
  const q = useQuery({
    queryKey: key,
    queryFn: () => getBoard({ data: { caseId: props.caseId } }),
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const last = useRef(props.signal);
  useEffect(() => {
    if (last.current !== props.signal) {
      last.current = props.signal;
      void q.refetch();
    }
  }, [props.signal, q.refetch]);
  if (!q.data)
    return (
      <div className="ja">
        {q.isError ? (
          <p role="alert">
            {errorText(q.error)} <button onClick={() => q.refetch()}>Tentar novamente</button>
          </p>
        ) : (
          <p role="status">Abrindo análise…</p>
        )}
      </div>
    );
  return (
    <Desk
      {...props}
      model={q.data}
      error={q.isError}
      refresh={() => {
        void qc.invalidateQueries({ queryKey: ["tasks", props.caseId] });
        void q.refetch();
      }}
      replace={(model) => qc.setQueryData(key, model)}
    />
  );
}
export function Desk({
  caseId,
  title,
  ask,
  model,
  refresh,
  replace,
  error,
}: Props & { model: Model; refresh: () => void; replace: (m: Model) => void; error: boolean }) {
  const { book: b, docs, editor, user, questions } = model;
  const [tab, select] = useState("Matriz"),
    [busy, wait] = useState(false),
    [filter, search] = useState(""),
    [kind, choose] = useState(""),
    [selected, pick] = useState(""),
    [hist, history] = useState<Model | null>(null);
  const [working, edit] = useState<{ i: Entry; s: Source[]; revision: number } | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const jump = () => top.current?.scrollIntoView({ block: "start", behavior: "instant" });
  const begin = (i: Entry, s: Source[] = []) => {
    edit({ i, s, revision: b.revision });
    jump();
  };
  const move = (n: string) => {
    if (working && !confirm("Sair sem salvar as alterações?")) return;
    edit(null);
    select(n);
    search("");
    choose("");
    jump();
  };
  const pending = changed(b, docs),
    report = exposure(b.items),
    alerts = issues(b, docs);
  const first = pending.find(
    (d) => d.count > 0 && (d.status === "ready" || d.status.startsWith("partial")),
  );
  const preview = useQuery({
    queryKey: ["analysis-index", caseId, first?.id, first?.version, b.revision, 0],
    queryFn: () =>
      import("@/lib/analysis/board.functions").then((api) =>
        api.inspectFile({ data: { caseId, document: first!.id, start: 0 } }),
      ),
    enabled: !!first && !!b.items.length,
    staleTime: 300000,
    retry: false,
  });
  const file = docs.find((d) => d.id === selected) || pending[0] || docs[0];
  const available = docs.filter(
    (d) =>
      !b.internal.includes(d.id) &&
      d.count > 0 &&
      (d.status === "ready" || d.status.startsWith("partial")),
  );
  const run = (prompt: string, ids: string[]) => {
    const valid = available.filter((d) => !ids.length || ids.includes(d.id));
    if (!valid.length) {
      toast.error("Selecione arquivos com leitura disponível.");
      return;
    }
    ask(
      prompt,
      valid.map((d) => d.id),
    );
  };
  const write = async (action: Action) => {
    if (!editor || busy) return false;
    wait(true);
    try {
      const book = await changeBoard({
        data: { caseId, revision: working?.revision ?? b.revision, action },
      });
      replace({ ...model, book });
      edit(null);
      history(null);
      toast.success("Versão " + book.revision + " salva");
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      wait(false);
    }
  };
  const showVersion = async (rev: number) => {
    try {
      history(await getBoard({ data: { caseId, rev } }));
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const download = async (which: string) => {
    wait(true);
    try {
      if (which === "xlsx") await exportXlsx(b, docs);
      else if (which === "final") {
        const current = await verifyFinalBoardExport({ data: { caseId, revision: b.revision } });
        await word(current.book, title, current.docs, true);
      } else await word(b, title, docs, false);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      wait(false);
    }
  };
  const all = b.items
    .filter(
      (t) =>
        (!kind || kind === t.kind) &&
        [t.title, t.person, t.position, t.opposing, t.conclusion, t.finding]
          .join(" ")
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
    )
    .sort((a, c) => (a.date || "9999").localeCompare(c.date || "9999"));
  const items = all.filter((i) =>
    tab === "Perícia"
      ? i.kind === "Quesito"
      : tab === "Audiência"
        ? i.kind === "Audiência"
        : tab === "Valores"
          ? i.kind === "Pedido"
          : true,
  );
  const records = (i: RecordItem) => (
    <details className="ja-item" key={i.id + ":" + i.version}>
      <summary>
        <small>
          {i.kind} {i.date && " · " + i.date.split("-").reverse().join("/")} · {i.finding} ·{" "}
          {i.review?.decision ?? "Sem revisão"}
        </small>
        <b>{i.title}</b>
        {i.kind === "Pedido" && (
          <span>
            {brl(balance(i))}
            {i.alternative && " · Alternativo"}
          </span>
        )}
      </summary>
      {i.person && (
        <p>
          <b>{i.person}</b>
        </p>
      )}
      <LiteralEvidence i={i} />
      {[i.position, i.opposing, i.conclusion].map((v, n) =>
        v ? (
          <p key={n}>
            <small>
              {
                (i.kind === "Audiência"
                  ? ["Declaração", "Confronto", "Perguntas"]
                  : i.kind === "Quesito"
                    ? ["Pergunta", "Resposta", "Análise"]
                    : ["Posição", "Contraposição", "Conclusão"])[n]
              }
            </small>
            {v}
          </p>
        ) : null,
      )}
      {i.kind === "Pedido" && (
        <>
          <p>
            Pedido {brl(i.requested)} · Base {brl(i.supported)} · Controvertido {brl(i.disputed)}
          </p>
          {i.payments.map((p) => (
            <p key={p.ref}>
              {p.ref} · {brl(p.amount)}
            </p>
          ))}
        </>
      )}
      {i.links.map((k) => (
        <p key={k}>Depende de {b.items.find((x) => x.id === k)?.title}</p>
      ))}
      {i.sources.map((s) => (
        <div key={s.id}>
          <small>{i.counter.includes(s.id) ? "Contraponto" : "Fundamento"}</small>
          <Evidence s={s} />
        </div>
      ))}
      {checks(i, b.items).map((s) => (
        <p key={s} className="ja-warn">
          {s}
        </p>
      ))}
      <div className="ja-row">
        {editor && <button onClick={() => begin(i, i.sources)}>Editar</button>}
        <button
          onClick={() =>
            run(
              "Confronte as fontes deste item, busque evidências contrárias e indique qualquer inferência ou valor não demonstrado. Cite páginas. " +
                i.title +
                " " +
                i.position.slice(0, 1400),
              [],
            )
          }
        >
          Conferir no agente
        </button>
        {editor && (
          <>
            <button
              onClick={async () => {
                try {
                  await createTask({
                    data: {
                      title: ("Conferir · " + i.title).slice(0, 300),
                      case_id: caseId,
                      description: i.conclusion || i.position,
                      priority: "medium",
                      status: "pending",
                      assigned_to_user_id: user,
                    },
                  });
                  toast.success("Tarefa criada nos prazos do caso.");
                  refresh();
                } catch (e) {
                  toast.error(errorText(e));
                }
              }}
            >
              Criar tarefa
            </button>
            <button
              onClick={() => {
                if (confirm("Retirar o item da versão atual?"))
                  void write({ type: "remove", id: i.id });
              }}
            >
              Retirar
            </button>
          </>
        )}
      </div>
    </details>
  );
  const snapshot = hist?.book ?? b;
  return (
    <div className="ja" ref={top}>
      <div className="ja-head">
        <div>
          <small>
            JurisMind AI · Versão {b.revision}
            {!editor && " · Consulta"}
          </small>
          <h2>Análise do processo</h2>
        </div>
        <button onClick={() => refresh()}>Atualizar</button>
      </div>
      {error && <p role="alert">Não foi possível atualizar o acervo. Confira a conexão.</p>}
      <div className="ja-stats">
        {[
          ["Juntadas", "Para conferir", pending.length],
          ["Matriz", "Pontos em análise", b.items.length],
          [
            "Revisão",
            "Sem aprovação",
            b.items.filter((i) => i.review?.decision !== "Aprovado").length,
          ],
          ["Valores", "Saldo documental", brl(report.net)],
        ].map(([target, label, n]) => (
          <button key={label} onClick={() => move(String(target))}>
            <small>{label}</small>
            <strong>{n}</strong>
          </button>
        ))}
      </div>
      <nav aria-label="Áreas da análise">
        {screens
          .filter((t) => editor || t !== "Cliente")
          .map((t) => (
            <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => move(t)}>
              {t}
            </button>
          ))}
      </nav>
      <fieldset disabled={busy}>
        {working ? (
          <Editor
            caseId={caseId}
            initial={working.i}
            initialSources={working.s}
            docs={docs}
            book={b}
            save={(item) => write({ type: "save", item })}
            close={() => edit(null)}
            busy={busy}
          />
        ) : (
          <>
            {["Matriz", "Perícia", "Audiência", "Valores"].includes(tab) && (
              <>
                {tab === "Matriz" && pending.length > 0 && (
                  <div className="ja-note">
                    <strong>
                      {pending.length}{" "}
                      {pending.length === 1 ? "arquivo sem triagem" : "arquivos sem triagem"}
                    </strong>
                    <p>{first?.name || pending[0].name}</p>
                    {preview.data && preview.data.revision === b.revision && (
                      <p>
                        {preview.data.hits.length
                          ? "Verificar · " +
                            b.items
                              .filter((i) => preview.data.hits.some((h) => h.id === i.id))
                              .map((i) => i.title)
                              .slice(0, 4)
                              .join(" · ")
                          : "Sem coincidência direta neste recorte. Confira a fonte."}
                        {preview.data.more ? " Há outros trechos a examinar." : ""}
                      </p>
                    )}
                    <button
                      onClick={() => {
                        pick(first?.id || pending[0].id);
                        move("Juntadas");
                      }}
                    >
                      Ver possíveis impactos
                    </button>
                  </div>
                )}
                {tab === "Valores" && (
                  <>
                    <h3>Exposição em reais</h3>
                    <div className="ja-stats">
                      {[
                        ["Pedido", report.requested],
                        ["Base documentada", report.supported],
                        ["Controvertido", report.disputed],
                        ["Saldo após baixas", report.net],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <small>{label}</small>
                          <b>{brl(value as number | null)}</b>
                        </div>
                      ))}
                    </div>
                    <p>
                      Totais de trabalho · {report.unknown} sem base e {report.excluded}{" "}
                      alternativo(s) excluído(s). Os valores controvertidos são informativos.
                      Confira as premissas antes de consolidar.
                    </p>
                  </>
                )}
                {tab === "Perícia" && (
                  <>
                    <h3>Conferência do laudo</h3>
                    <p>
                      {questions.length} quesitos cadastrados ·{" "}
                      {questions.filter((q) => !q.answer?.trim()).length} sem resposta cadastrada.
                      Confira as remissões e a metodologia nas fontes.
                    </p>
                    {questions
                      .filter((q) => !b.items.some((t) => t.questionId === q.id))
                      .map((q) => (
                        <details key={q.id}>
                          <summary>
                            {q.source} · Quesito {q.number} · {q.question.slice(0, 120)}
                          </summary>
                          <p>{q.question}</p>
                          <p>{q.answer || "Sem resposta cadastrada"}</p>
                          {editor && (
                            <button
                              onClick={() =>
                                begin({
                                  ...draft("Quesito"),
                                  title: q.source + " · Quesito " + (q.number ?? "sem número"),
                                  person: q.source,
                                  questionId: q.id,
                                  position: q.question,
                                  opposing: q.answer ?? "",
                                })
                              }
                            >
                              Conferir resposta
                            </button>
                          )}
                        </details>
                      ))}
                  </>
                )}
                {tab === "Audiência" && (
                  <p>
                    Organize as testemunhas por data. Vincule as declarações, o documento de
                    confronto e as perguntas de cada depoimento.
                  </p>
                )}
                <div className="ja-row">
                  {editor && (
                    <button
                      className="ja-main"
                      onClick={() =>
                        begin(
                          draft(
                            tab === "Perícia"
                              ? "Quesito"
                              : tab === "Audiência"
                                ? "Audiência"
                                : tab === "Valores"
                                  ? "Pedido"
                                  : kind
                                    ? (kind as Entry["kind"])
                                    : "Pedido",
                          ),
                        )
                      }
                    >
                      Adicionar{" "}
                      {tab === "Perícia"
                        ? "quesito"
                        : tab === "Audiência"
                          ? "depoimento"
                          : tab === "Valores"
                            ? "pedido"
                            : "item"}
                    </button>
                  )}
                  {workflows.map(
                    ([label, p], n) =>
                      (tab === "Matriz"
                        ? [0, 3, 4].includes(n)
                        : tab === "Perícia"
                          ? n === 1
                          : tab === "Audiência"
                            ? n === 2
                            : false) && (
                        <button key={label} onClick={() => run(p, [])}>
                          {label} com IA
                        </button>
                      ),
                  )}
                </div>
                <div className="ja-fields">
                  <input
                    aria-label="Buscar na matriz"
                    type="search"
                    placeholder="Buscar assunto, parte ou conclusão"
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                  {tab === "Matriz" && (
                    <select
                      aria-label="Tipo de item"
                      value={kind}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="">Todos os tipos</option>
                      {types.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  )}
                </div>
                {items.length ? (
                  items.map(records)
                ) : (
                  <p>
                    {filter
                      ? "Sem resultados."
                      : "Registre o primeiro ponto e vincule a prova diretamente aos autos."}
                  </p>
                )}
              </>
            )}
            {tab === "Juntadas" && (
              <>
                <h3>Leitura e mudanças</h3>
                <p>
                  {available.length} com trechos disponíveis ·{" "}
                  {docs.filter((d) => d.status.startsWith("partial")).length} com leitura parcial ·{" "}
                  {b.internal.length} interno(s). Arquivos internos ficam fora da matriz e das novas
                  buscas do chat.
                </p>
                {!docs.length && <p>Inclua os autos na aba Documentos.</p>}
                <div className="ja-split">
                  <div className="ja-list">
                    {docs.map((d) => (
                      <button
                        key={d.id}
                        aria-pressed={file?.id === d.id}
                        onClick={() => pick(d.id)}
                      >
                        {d.name}
                        <small>
                          {b.internal.includes(d.id)
                            ? "Interno"
                            : b.seen[d.id] === d.version
                              ? "Triado"
                              : "A conferir"}{" "}
                          · {d.count} trechos{duplicate(d, docs) ? " · Duplicado" : ""}
                        </small>
                      </button>
                    ))}
                  </div>
                  {file && (
                    <div>
                      <p>
                        {file.status === "ready"
                          ? file.count
                            ? "Indexado"
                            : "Sem trechos disponíveis"
                          : file.status}
                      </p>
                      {editor && (
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                "Alterar o acervo de análise? O arquivo original e versões anteriores serão preservados.",
                              )
                            )
                              void write({
                                type: "exclude",
                                id: file.id,
                                internal: !b.internal.includes(file.id),
                              });
                          }}
                        >
                          {b.internal.includes(file.id)
                            ? "Reintegrar aos autos"
                            : "Marcar como interno"}
                        </button>
                      )}
                      {!b.internal.includes(file.id) && file.count > 0 && (
                        <Inspection
                          key={file.id + file.version + b.revision}
                          d={file}
                          docs={docs}
                          book={b}
                          edit={editor}
                          write={write}
                          create={(s) =>
                            begin({ ...draft("Fato"), refs: [s.id], position: s.text }, [s])
                          }
                          caseId={caseId}
                          ask={run}
                        />
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
            {tab === "Revisão" && (
              <>
                <h3>Segunda leitura</h3>
                <p>
                  Uma pessoa diferente do autor confere os trechos, registra sua avaliação e compara
                  as conclusões. Alterações reabrem os itens dependentes.
                </p>
                <button
                  onClick={() =>
                    run(
                      "Revisão independente dos autos. Faça uma análise nova, limitada aos documentos. Sem pressupor a conclusão da equipe, confronte as alegações, recalcule os valores demonstráveis e localize prova contrária e lacunas. Cite os trechos e indique o que requer validação humana. Questões: " +
                        b.items
                          .map((i) => i.title)
                          .join(" | ")
                          .slice(0, 2400),
                      [],
                    )
                  }
                >
                  Solicitar leitura independente à IA
                </button>
                {!b.items.length && <p>Nenhum item na matriz.</p>}
                {b.items.map((i) => (
                  <Review key={i.id + b.revision} i={i} user={user} write={write} can={editor} />
                ))}
              </>
            )}
            {tab === "Entregas" && (
              <>
                <h3>Peça, memória e fontes</h3>
                <p>
                  O Word reúne o texto e o caderno de prova. O Excel inclui os pedidos, baixas,
                  fórmulas e trechos de origem. Os arquivos são para conferência da equipe.
                </p>
                <div className="ja-row">
                  <button disabled={!b.items.length} onClick={() => download("draft")}>
                    Minuta em Word
                  </button>
                  <button disabled={!b.items.length} onClick={() => download("xlsx")}>
                    Memória em Excel
                  </button>
                  <button
                    disabled={!b.items.length || !!pending.length || !!alerts.length}
                    className="ja-main"
                    onClick={() => download("final")}
                  >
                    Word conferido
                  </button>
                </div>
                <h4>Conferência da versão {b.revision}</h4>
                <p>
                  {pending.length} documentos sem triagem · {alerts.length} alerta(s)
                </p>
                {alerts.map((s, n) => (
                  <p key={n}>{s}</p>
                ))}
              </>
            )}
            {tab === "Cliente" && editor && (
              <>
                <button onClick={() => run(workflows[5][1], [])}>
                  Preparar sugestão no agente
                </button>
                <ClientPanel caseId={caseId} />
              </>
            )}
            {tab === "Histórico" && (
              <>
                <div className="ja-row">
                  <button
                    disabled={snapshot.revision <= 1}
                    onClick={() => showVersion(snapshot.revision - 1)}
                  >
                    Anterior
                  </button>
                  <b>
                    Versão {snapshot.revision} de {b.revision}
                  </b>
                  <button
                    disabled={snapshot.revision >= b.revision}
                    onClick={() => showVersion(snapshot.revision + 1)}
                  >
                    Seguinte
                  </button>
                  <button onClick={() => history(null)}>Atual</button>
                </div>
                <p>{snapshot.event}</p>
                {snapshot.at && (
                  <small>
                    {new Date(snapshot.at).toLocaleString("pt-BR")} · {snapshot.by}
                  </small>
                )}
                {snapshot.items.map((i) => (
                  <details key={i.id}>
                    <summary>
                      {i.title} · {brl(balance(i))}
                    </summary>
                    <p>{i.position}</p>
                    <p>{i.opposing}</p>
                    <p>{i.conclusion}</p>
                    <p>
                      {i.review?.decision} {i.review?.note}
                    </p>
                    {i.sources.map((s) => (
                      <Evidence s={s} key={s.id} />
                    ))}
                    {editor && snapshot.revision < b.revision && (
                      <button
                        onClick={() => {
                          if (confirm("Retomar este item como nova versão para revisão?"))
                            void write({ type: "restore", item: i });
                        }}
                      >
                        Retomar em nova versão
                      </button>
                    )}
                  </details>
                ))}
              </>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
