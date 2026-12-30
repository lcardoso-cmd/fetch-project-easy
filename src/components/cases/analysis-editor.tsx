import { useState } from "react";
import { getDocumentUrl } from "@/lib/documents.functions";
import { searchBoard } from "@/lib/analysis/board.functions";
import {
  types,
  findings,
  location,
  parseMoney,
  entry,
  validate,
  type Entry,
  type Book,
  type Doc,
  type Source,
} from "@/lib/analysis/core";
import { toast } from "sonner";
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Operação não concluída.";
export function Evidence({ s }: { s: Source }) {
  const [url, set] = useState("");
  return (
    <div className="ja-evidence">
      <b>{location(s)}</b>
      {s.text.length > 660 ? (
        <details>
          <summary>{s.text.slice(0, 350)}…</summary>
          <p>{s.text.slice(350)}</p>
        </details>
      ) : (
        <p>{s.text}</p>
      )}
      {url ? (
        <a
          href={url}
          rel="noreferrer"
          target="_blank"
          onClick={() => setTimeout(() => set(""), 1000)}
        >
          Abrir arquivo ↗
        </a>
      ) : (
        <button
          type="button"
          onClick={async () => {
            try {
              const r = await getDocumentUrl({ data: { id: s.document } });
              set(r.url + (s.local ? "#page=" + s.local : ""));
            } catch (e) {
              toast.error(errorText(e));
            }
          }}
        >
          Gerar acesso ao original
        </button>
      )}
    </div>
  );
}
const moneyText = (n: number | null) => (n === null ? "" : (n / 100).toFixed(2).replace(".", ","));
export function Editor({
  initial,
  initialSources,
  caseId,
  book,
  docs,
  save,
  close,
  busy,
}: {
  initial: Entry;
  initialSources: Source[];
  caseId: string;
  book: Book;
  docs: Doc[];
  save: (i: Entry) => Promise<boolean>;
  close: () => void;
  busy: boolean;
}) {
  const [i, set] = useState(initial),
    [sources, setSources] = useState(initialSources);
  const [document, setDoc] = useState(""),
    [term, setTerm] = useState(""),
    [page, setPage] = useState(""),
    [results, show] = useState<Source[]>([]),
    [searching, wait] = useState(false),
    [offset, setOffset] = useState(0),
    [searched, done] = useState(false);
  const [payments, pay] = useState(i.payments.map((p) => ({ ...p, amount: moneyText(p.amount) })));
  const [error, warn] = useState("");
  const patch = (change: Partial<Entry>) => set({ ...i, ...change });
  const labels: Record<Entry["kind"], string[]> = {
    Pedido: ["Fundamento e premissas", "Defesa e contraprova", "Conclusão sobre o pedido"],
    Fato: ["O que ocorreu", "Versão divergente", "Efeito no processo"],
    Quesito: [
      "Pergunta original",
      "Resposta do laudo",
      "Crítica técnica e esclarecimento solicitado",
    ],
    Audiência: [
      "Declaração ou fato a esclarecer",
      "Trecho divergente",
      "Perguntas para a audiência",
    ],
    Diligência: ["Documento em falta", "Providência solicitada", "Efeito da lacuna"],
    Decisão: ["Pedido e fundamento", "Decisão e dispositivo", "Pontos para revisão"],
    Contrato: ["Cláusula e versão", "Aditivo ou ocorrência", "Impacto e premissas"],
    "Ordem processual": ["Pedido de exibição", "Objeção ou resposta", "Decisão e cumprimento"],
  };
  const search = async (start = 0) => {
    wait(true);
    try {
      const r = await searchBoard({
        data: { caseId, document, term, page: page ? Number(page) : undefined, start },
      });
      show(r);
      setOffset(start);
      done(true);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      wait(false);
    }
  };
  function link(s: Source, k: "refs" | "counter") {
    patch({ [k]: [...i[k], s.id] });
    setSources([...sources, s]);
  }
  return (
    <form
      className="ja-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        warn("");
        try {
          const money = (k: string) => parseMoney(String(form.get(k) ?? ""));
          const item = entry.parse({
            ...i,
            requested: money("requested"),
            supported: money("supported"),
            disputed: money("disputed"),
            payments: payments.map((p) => ({ ...p, amount: parseMoney(p.amount) })),
          });
          validate(item, book.items);
          await save(item);
        } catch (e) {
          warn(
            e instanceof Error && e.name === "ZodError"
              ? "Confira datas, valores, fontes e campos obrigatórios."
              : errorText(e),
          );
        }
      }}
    >
      <div className="ja-row">
        <h3>
          {book.items.some((t) => t.id === i.id) ? "Editar" : "Registrar"} · {i.kind}
        </h3>
        <button type="button" onClick={close}>
          Cancelar
        </button>
      </div>
      <div className="ja-fields">
        <label>
          Tipo
          <select
            disabled={!!i.questionId || book.items.some((t) => t.id === i.id) || !!payments.length}
            value={i.kind}
            onChange={(e) => patch({ kind: e.target.value as Entry["kind"], alternative: "" })}
          >
            {types.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Data do fato ou ato
          <input type="date" value={i.date} onChange={(e) => patch({ date: e.target.value })} />
        </label>
      </div>
      <label>
        Assunto
        <input
          required
          maxLength={450}
          value={i.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <label>
        {i.kind === "Audiência" ? "Testemunha ou depoente" : "Parte, origem ou responsável"}
        <input
          value={i.person}
          maxLength={160}
          onChange={(e) => patch({ person: e.target.value })}
        />
      </label>
      <div className="ja-fields">
        {(["position", "opposing"] as const).map((k, n) => (
          <label key={k}>
            {labels[i.kind][n]}
            <textarea
              rows={4}
              maxLength={5000}
              value={i[k]}
              onChange={(e) => patch({ [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label>
        {labels[i.kind][2]}
        <textarea
          rows={3}
          maxLength={5000}
          value={i.conclusion}
          onChange={(e) => patch({ conclusion: e.target.value })}
        />
      </label>
      <label>
        Resultado
        <select
          value={i.finding}
          onChange={(e) => patch({ finding: e.target.value as Entry["finding"] })}
        >
          {findings.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <h4>Prova documental</h4>
      {sources.map((s) => (
        <div key={s.id}>
          <small>{i.refs.includes(s.id) ? "Fundamento" : "Contraponto"}</small>
          <Evidence s={s} />
          <button
            type="button"
            onClick={() => {
              patch({
                refs: i.refs.filter((k) => k !== s.id),
                counter: i.counter.filter((k) => k !== s.id),
              });
              setSources(sources.filter((t) => t.id !== s.id));
              pay(payments.map((p) => (p.source === s.id ? { ...p, source: "" } : p)));
            }}
          >
            Desvincular
          </button>
        </div>
      ))}
      <div
        className="ja-box"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            void search();
          }
        }}
      >
        <label>
          Documento
          <select
            value={document}
            onChange={(e) => {
              setDoc(e.target.value);
              show([]);
              done(false);
            }}
          >
            <option value="">Todos os documentos da análise</option>
            {docs
              .filter((d) => !book.internal.includes(d.id))
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </label>
        <div className="ja-fields">
          <label>
            Texto exato
            <input maxLength={200} value={term} onChange={(e) => setTerm(e.target.value)} />
          </label>
          <label>
            Página do PDF original
            <input type="number" min={1} value={page} onChange={(e) => setPage(e.target.value)} />
          </label>
        </div>
        <button type="button" disabled={searching} onClick={() => search()}>
          {searching ? "Buscando…" : "Procurar trecho"}
        </button>
        {searched && !results.length && <p>Nenhum trecho localizado neste recorte.</p>}
        {results.map((s) => (
          <div key={s.id}>
            <Evidence s={s} />
            {!sources.some((t) => t.id === s.id) && (
              <div className="ja-row">
                <button type="button" onClick={() => link(s, "refs")}>
                  Vincular fundamento
                </button>
                <button type="button" onClick={() => link(s, "counter")}>
                  Vincular contraponto
                </button>
              </div>
            )}
          </div>
        ))}
        {offset > 0 && (
          <button type="button" onClick={() => search(offset - 20)}>
            Anteriores
          </button>
        )}
        {results.length === 20 && (
          <button type="button" onClick={() => search(offset + 20)}>
            Próximos
          </button>
        )}
      </div>
      {i.kind === "Pedido" && (
        <>
          <h4>Memória de cálculo em reais</h4>
          <p>
            A base documentada é o valor antes das baixas. Deixe em branco valores desconhecidos.
          </p>
          <div className="ja-fields">
            {(["requested", "supported", "disputed"] as const).map((k, n) => (
              <label key={k}>
                {["Pedido", "Base documentada", "Controvertido"][n]}
                <input
                  name={k}
                  inputMode="decimal"
                  placeholder="0,00"
                  defaultValue={moneyText(i[k])}
                />
              </label>
            ))}
            <label>
              Grupo alternativo, excluído do total
              <input
                maxLength={80}
                placeholder="Deixe vazio para somar"
                value={i.alternative}
                onChange={(e) => patch({ alternative: e.target.value })}
              />
            </label>
          </div>
          {payments.map((p, n) => (
            <div className="ja-box" key={n}>
              <div className="ja-fields">
                <label>
                  Referência da baixa
                  <input
                    required
                    maxLength={120}
                    value={p.ref}
                    onChange={(e) =>
                      pay(payments.map((t, k) => (n === k ? { ...t, ref: e.target.value } : t)))
                    }
                  />
                </label>
                <label>
                  Valor baixado
                  <input
                    inputMode="decimal"
                    required
                    value={p.amount}
                    onChange={(e) =>
                      pay(payments.map((t, k) => (n === k ? { ...t, amount: e.target.value } : t)))
                    }
                  />
                </label>
              </div>
              <label>
                Comprovante
                <select
                  required
                  value={p.source}
                  onChange={(e) =>
                    pay(payments.map((t, k) => (n === k ? { ...t, source: e.target.value } : t)))
                  }
                >
                  <option value="">Selecione um fundamento vinculado</option>
                  {sources
                    .filter((s) => i.refs.includes(s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {location(s)}
                      </option>
                    ))}
                </select>
              </label>
              <button type="button" onClick={() => pay(payments.filter((_, k) => k !== n))}>
                Retirar baixa
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => pay([...payments, { ref: "", source: i.refs[0] ?? "", amount: "" }])}
          >
            Adicionar baixa
          </button>
        </>
      )}
      {book.items.some((t) => t.id !== i.id) && (
        <details>
          <summary>Depende de outros itens ({i.links.length})</summary>
          {book.items
            .filter((t) => t.id !== i.id)
            .map((t) => (
              <label className="ja-check" key={t.id}>
                <input
                  type="checkbox"
                  checked={i.links.includes(t.id)}
                  onChange={(e) =>
                    patch({
                      links: e.target.checked
                        ? [...i.links, t.id]
                        : i.links.filter((v) => v !== t.id),
                    })
                  }
                />
                {t.title}
              </label>
            ))}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="ja-row">
        <button disabled={busy} className="ja-main">
          Salvar versão
        </button>
        <button type="button" onClick={close}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
