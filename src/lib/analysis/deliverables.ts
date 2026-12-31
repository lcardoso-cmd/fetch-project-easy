import {
  balance,
  checks,
  location,
  exposure,
  brl,
  literalEvidenceChecks,
  type Book,
  type Doc,
  type RecordItem,
} from "./core";
export function issues(book: Book, docs: Doc[]) {
  return book.items.flatMap((i) =>
    [
      ...checks(i, book.items),
      ...(i.review?.decision === "Aprovado" ? [] : ["Sem segunda aprovação"]),
      ...i.sources.flatMap((s) => {
        const d = docs.find((v) => v.id === s.document);
        return !d || book.internal.includes(d.id)
          ? ["Fonte fora do acervo"]
          : d.status !== "ready" || book.seen[d.id] !== d.version
            ? ["Fonte pendente de triagem"]
            : [];
      }),
    ].map((reason) => i.title + " · " + reason),
  );
}
// Mesma condição de liberação no servidor e no arquivo Word.
export function assertFinalExportReady(b: Book, docs: Doc[]) {
  const incompleteEvidence = b.items.some((i) => {
    const expected = new Set([...i.refs, ...i.counter]);
    return (
      !expected.size ||
      expected.size !== i.sources.length ||
      new Set(i.sources.map((s) => s.id)).size !== expected.size ||
      i.sources.some((s) => !expected.has(s.id))
    );
  });
  if (
    issues(b, docs).length ||
    !b.items.length ||
    incompleteEvidence ||
    docs.some((d) => !b.internal.includes(d.id) && b.seen[d.id] !== d.version)
  )
    throw Error("Há pendências. Use a minuta para revisão.");
}
const name = (b: Book) => "JurisMind-Analise-v" + b.revision;
function refs(i: RecordItem) {
  return i.sources
    .map((s) => (i.counter.includes(s.id) ? "Contraponto · " : "") + location(s))
    .join("\n");
}
export async function workbook(b: Book, docs: Doc[]) {
  const X = await import("xlsx");
  const wb = X.utils.book_new();
  type Cell = string | number | null | { t: "n"; v: number; f: string };
  const sheet = (title: string, rows: Cell[][], widths: number[]) => {
    const ws = X.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths.map((wch) => ({ wch }));
    if (rows.length > 1)
      ws["!autofilter"] = {
        ref: X.utils.encode_range({ r: 0, c: 0 }, { r: rows.length - 1, c: rows[0].length - 1 }),
      };
    X.utils.book_append_sheet(wb, ws, title);
    return ws;
  };
  const f = (formula: string, value: number): Cell => ({ t: "n", v: value / 100, f: formula });
  const amount = (n: number | null) => (n === null ? null : n / 100);
  const items = b.items.filter((i) => i.kind === "Pedido");
  const payments = items.flatMap((i) =>
    i.payments.map((p) => [
      i.id,
      i.title,
      p.ref,
      p.amount / 100,
      location(i.sources.find((s) => s.id === p.source)!),
    ]),
  );
  const last = Math.max(2, payments.length + 1);
  const rows = items.map((i, k) => {
    const n = k + 2,
      total = i.payments.reduce((v, p) => v + p.amount, 0),
      net = balance(i);
    return [
      i.id,
      i.title,
      amount(i.requested),
      amount(i.supported),
      amount(i.disputed),
      f("SUMIF(Baixas!$A$2:$A$" + last + ",A" + n + ",Baixas!$D$2:$D$" + last + ")", total),
      net === null ? null : f("ROUND(D" + n + "-F" + n + ",2)", net),
      i.alternative ? "Alternativo · " + i.alternative : "Incluir",
      refs(i),
      i.conclusion,
      i.review?.decision ?? "Pendente",
    ];
  });
  const summary = exposure(items),
    end = rows.length + 1;
  const sum = (col: string, v: number | null) =>
    v === null ? null : f("SUMIF(H2:H" + end + ',"Incluir",' + col + "2:" + col + end + ")", v);
  const ws = sheet(
    "Pedidos",
    [
      [
        "ID",
        "Pedido",
        "Pedido (R$)",
        "Base documentada",
        "Controvertido",
        "Baixas",
        "Saldo documental",
        "Consolidação",
        "Referências",
        "Premissas",
        "Revisão",
      ],
      ...rows,
      ...(rows.length
        ? [
            [
              "",
              "Total sem alternativos",
              sum("C", summary.requested),
              sum("D", summary.supported),
              sum("E", summary.disputed),
              sum(
                "F",
                items
                  .filter((t) => !t.alternative)
                  .flatMap((t) => t.payments)
                  .reduce((a, p) => a + p.amount, 0),
              ),
              sum("G", summary.net),
              "",
              "",
              "",
              "",
            ],
          ]
        : []),
    ],
    [38, 44, 20, 22, 20, 20, 20, 22, 55, 55, 20],
  );
  if (rows.length) ws["!autofilter"] = { ref: "A1:K" + end };
  for (let row = 2; row <= end + 1; row++)
    for (const col of "CDEFG") {
      const cell = ws[col + row];
      if (cell) cell.z = "#,##0.00";
    }
  sheet(
    "Baixas",
    [["ID do pedido", "Pedido", "Referência única", "Valor (R$)", "Origem"], ...payments],
    [38, 36, 26, 18, 60],
  );
  sheet(
    "Matriz",
    [
      [
        "ID",
        "Tipo",
        "Tema",
        "Data",
        "Parte ou responsável",
        "Posição",
        "Contraposição",
        "Análise",
        "Conclusão",
        "Vínculos",
        "Versão",
      ],
      ...b.items.map((i) => [
        i.id,
        i.kind,
        i.title,
        i.date,
        i.person,
        i.position,
        i.opposing,
        i.finding,
        i.conclusion,
        i.links.join(", "),
        i.version,
      ]),
    ],
    [38, 20, 45, 15, 22, 55, 55, 22, 55, 42, 12],
  );
  sheet(
    "Fontes",
    [
      [
        "ID do item",
        "Item",
        "Papel",
        "Documento",
        "Página",
        "Folha verificada",
        "Local",
        "Trecho",
        "ID do trecho",
      ],
      ...b.items.flatMap((i) =>
        i.sources.map((s) => [
          i.id,
          i.title,
          i.counter.includes(s.id) ? "Contraponto" : "Fundamento",
          s.name,
          s.page,
          s.folio,
          s.place,
          s.text,
          s.id,
        ]),
      ),
    ],
    [38, 40, 18, 40, 12, 18, 22, 80, 38],
  );
  sheet(
    "Controle",
    [
      ["Revisão interna", "Versão " + b.revision],
      [
        "Critério",
        "Saldo = base documentada menos baixas. Valor controvertido é informativo. Não somar pedidos alternativos.",
      ],
      [
        "Campos vazios",
        "Dados não informados. Não equivalem a zero. Confira os totais antes de usar.",
      ],
      ...issues(b, docs).map((t) => ["Conferir", t]),
      [
        "Conferência literal",
        "Valores R$ e datas em trechos vinculados. Coincidência não é confirmação semântica; total derivado pode não constar como literal.",
      ],
      ...b.items.flatMap((i) =>
        literalEvidenceChecks(i).map((c) => [
          c.status === "literal" ? "Literal localizado" : "Requer conferência",
          i.title +
            " · " +
            c.label +
            " · " +
            c.value +
            (c.locations.length ? " · " + c.locations.join(" | ") : ""),
        ]),
      ),
    ],
    [24, 90],
  );
  return { X, wb };
}
export async function exportXlsx(b: Book, docs: Doc[]) {
  const { X, wb } = await workbook(b, docs);
  X.writeFile(wb, name(b) + ".xlsx");
}
export async function word(b: Book, title: string, docs: Doc[], approved: boolean) {
  const { Document, Paragraph, HeadingLevel, TextRun, Packer } = await import("docx");
  const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_2 });
  const p = (text: string) =>
    new Paragraph({ spacing: { after: 130 }, children: [new TextRun({ text, size: 22 })] });
  const notes = issues(b, docs);
  if (approved) assertFinalExportReady(b, docs);
  const file = new Document({
    creator: "JurisMind",
    title,
    sections: [
      {
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
          p(
            (approved ? "Relatório conferido" : "Minuta interna para revisão") +
              " · Versão " +
              b.revision,
          ),
          ...(!approved && notes.length ? [h("Pontos para conferência"), ...notes.map(p)] : []),
          ...[...b.items]
            .sort((a, c) => (a.date || "9999").localeCompare(c.date || "9999"))
            .flatMap((i) => [
              h(i.kind + " · " + i.title),
              ...[i.date, i.person, i.position, i.opposing, i.finding, i.conclusion]
                .filter(Boolean)
                .map(p),
              ...(i.kind === "Pedido"
                ? [
                    p(
                      "Pedido " +
                        brl(i.requested) +
                        " | Base " +
                        brl(i.supported) +
                        " | Controvertido " +
                        brl(i.disputed) +
                        " | Saldo documental " +
                        brl(balance(i)),
                    ),
                    ...i.payments.map((t) => p("Baixa " + t.ref + " · " + brl(t.amount))),
                  ]
                : []),
              ...i.sources.map((s) =>
                p((i.counter.includes(s.id) ? "Contraponto · " : "Fonte · ") + location(s)),
              ),
            ]),
          h("Caderno de prova"),
          ...b.items.flatMap((i) =>
            i.sources.flatMap((s) => [p(i.title + " · " + location(s)), p(s.text)]),
          ),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(file);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name(b) + (approved ? "-conferido" : "-minuta") + ".docx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
