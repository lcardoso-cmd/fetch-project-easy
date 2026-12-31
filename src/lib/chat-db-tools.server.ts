import { isDocUsable, withIndexStatus } from "./documents/usable";
import { verifiedFolio } from "./rag/provenance";
// Tools de consulta direta ao banco (dados reais do caso), usadas pelo chat
// jurídico junto do RAG. Diferente dos trechos recuperados por similaridade,
// aqui o modelo consulta as tabelas de verdade: documentos, páginas completas,
// tarefas, prazos, publicações, propostas e outros casos da organização.
import type { ToolDef } from "./ai.server";

const MAX_TEXT_CHARS = 12_000;

export const DB_TOOL_NAMES = [
  "case_overview",
  "list_case_documents",
  "read_document_pages",
  "search_case_documents",
  "list_case_publications",
  "find_cases",
  "list_image_pages",
  "consult_process_status",
] as const;

export const dbToolDefs: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "consult_process_status",
      description:
        "Consulta agora o andamento público oficial de um processo no DataJud/CNJ e as publicações complementares do DJEN. Use quando o usuário pedir andamento, movimentações recentes, situação atual ou consulta ao tribunal. A ferramenta apenas consulta e prepara diferenças; qualquer alteração do cadastro exige confirmação do usuário no cartão.",
      parameters: {
        type: "object",
        properties: {
          cnj: {
            type: "string",
            description: "Número CNJ informado pelo usuário. Omita para usar o número cadastrado no caso.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "case_overview",
      description:
        "Números REAIS do caso vindos do banco: quantidade de documentos e status de leitura, trechos indexados, tarefas abertas/atrasadas, próximos prazos, publicações e propostas. Use sempre que a pergunta envolver contagem, situação, pendência ou 'o que temos no caso'.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "list_case_documents",
      description:
        "Lista os documentos do caso dentro da seleção autorizada (inclusive partes de documentos divididos), com status real de leitura, número de páginas e de trechos indexados. Use para saber o que existe no acervo antes de afirmar que algo não consta.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "read_document_pages",
      description:
        "Lê o texto indexado de um documento selecionado em um intervalo de páginas (numeração original do documento), sinalizando recortes ou truncamento. Use quando precisar do conteúdo completo de uma seção, e não apenas do trecho recuperado.",
      parameters: {
        type: "object",
        properties: {
          document_id: {
            type: "string",
            description: "ID do documento (obtido em list_case_documents ou nas fontes).",
          },
          filename_contains: {
            type: "string",
            description: "Alternativa ao id: parte do nome do arquivo.",
          },
          page_from: { type: "number", description: "Página inicial (numeração original)." },
          page_to: { type: "number", description: "Página final (numeração original)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_case_documents",
      description:
        "Busca literal (termo exato) dentro do texto indexado dos documentos selecionados do caso: números de processo, CPF/CNPJ, valores, nomes, datas, cláusulas. Complementa a busca semântica quando o termo precisa ser exato.",
      parameters: {
        type: "object",
        properties: {
          term: { type: "string", description: "Termo literal a localizar." },
          limit: { type: "number", description: "Máximo de ocorrências (1 a 30, padrão 10)." },
        },
        required: ["term"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_case_publications",
      description:
        "Lista publicações oficiais (diários da justiça) capturadas para este caso ou para o número do processo dele.",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Máximo de publicações (padrão 10)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_cases",
      description:
        "Procura outros casos da organização por título, número do processo, cliente ou parte. Use para verificar histórico do mesmo cliente ou casos relacionados.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Texto a procurar." },
          limit: { type: "number", description: "Máximo de casos (padrão 8)." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_image_pages",
      description:
        "Catálogo das páginas que são apenas imagem (sem texto próprio), com o tipo identificado de cada uma (nota fiscal, cartão de ponto, foto, recibo, assinatura). Use quando o usuário perguntar o que existe nas páginas em imagem, ou quando o texto não contiver um documento que provavelmente está digitalizado. Cite documento e página; a leitura completa dessas páginas só ocorre a pedido do usuário.",
      parameters: {
        type: "object",
        properties: {
          document_id: { type: "string", description: "Opcional: restringe a um documento." },
          contains: { type: "string", description: "Opcional: filtra pelo tipo/descrição." },
          limit: { type: "number", description: "Máximo de páginas (padrão 40)." },
        },
      },
    },
  },
];

interface DocRow {
  indexed_chunks: number;
  id: string;
  filename: string;
  processing_status: string;
  page_count: number | null;
  page_offset: number;
  part_index: number | null;
  part_count: number | null;
  split_group_id: string | null;
  file_size: number | null;
  created_at: string;
}

const num = (v: unknown, fallback: number, min: number, max: number) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

// Calculado pelo servidor a partir do caso, da seleção e das exclusões da análise.
export type DocumentScope = { metadataIds: readonly string[]; contentIds: readonly string[] };
export function documentScope(
  docs: Array<{ id: string }>,
  selected: Set<string> | null,
  excluded: readonly string[],
  active: readonly string[],
): DocumentScope {
  const internal = new Set(excluded);
  const metadataIds = docs.map((d) => d.id).filter((id) => !internal.has(id) && (!selected || selected.has(id)));
  const permitted = new Set(metadataIds);
  return { metadataIds, contentIds: active.filter((id) => permitted.has(id)) };
}

export async function runDbTool(opts: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  organizationId: string;
  caseId: string;
  userId: string;
  threadId?: string | null;
  name: string;
  args: Record<string, unknown>;
  documentScope: DocumentScope;
}): Promise<unknown> {
  const { supabase, organizationId, caseId, userId, threadId, name, args } = opts;
  // Sem escopo explícito, nenhuma ferramenta de documentos consulta o banco.
  const metadataIds = [...new Set(opts.documentScope?.metadataIds ?? [])];
  const metadataSet = new Set(metadataIds);
  const contentIds = [...new Set(opts.documentScope?.contentIds ?? [])].filter((id) => metadataSet.has(id));
  const contentSet = new Set(contentIds);
  const documentLabel = "Somente os documentos autorizados na seleção atual; documentos internos e não selecionados ficam fora.";
  const { baseDocumentName } = await import("./documents/naming");

  const fetchDocs = async (): Promise<DocRow[]> => {
    if (!metadataIds.length) return [];
    const { data, error } = await supabase
      .from("documents")
      .select(
        "id, filename, processing_status, page_count, page_offset, part_index, part_count, split_group_id, file_size, created_at, document_chunks(count)",
      )
      .eq("organization_id", organizationId)
      .eq("case_id", caseId)
      .in("id", metadataIds)
      .order("created_at", { ascending: true });
    if (error) throw new Error("Não foi possível consultar os documentos selecionados.");
    return (data ?? []).filter((d: { id: string }) => metadataSet.has(d.id)).map(withIndexStatus) as DocRow[];
  };

  if (name === "consult_process_status") {
    const { consultProcess } = await import("./case-tracking/process-search.server");
    return consultProcess({
      supabase,
      organizationId,
      userId,
      caseId,
      threadId,
      requestedCnj: args.cnj ? String(args.cnj) : null,
    });
  }

  if (name === "list_case_documents") {
    const docs = await fetchDocs();
    return {
      total: docs.length,
      escopo: documentLabel,
      documents: docs.map((d) => ({
        document_id: d.id,
        documento: baseDocumentName(d.filename),
        parte: d.part_index != null ? `${d.part_index}/${d.part_count ?? "?"}` : null,
        status_leitura: d.processing_status,
        paginas: d.page_count,
        primeira_pagina_original: d.page_offset + 1,
        trechos_indexados: d.indexed_chunks,
        enviado_em: d.created_at,
      })),
    };
  }

  if (name === "case_overview") {
    const docs = await fetchDocs();
    const ready = docs.filter(
      (d) => isDocUsable(d.processing_status),
    );
    const failed = docs.filter((d) => d.processing_status.startsWith("error") || ["failed", "empty", "cancelled"].includes(d.processing_status));
    const pending = docs.filter((d) => !ready.includes(d) && !failed.includes(d));
    const nowIso = new Date().toISOString();
    const [tasks, events, pubs, proposals] = await Promise.all([
      supabase
        .from("tasks")
        .select("id, title, status, priority, due_date")
        .eq("organization_id", organizationId)
        .eq("case_id", caseId)
        .neq("status", "done"),
      supabase
        .from("events")
        .select("id, title, event_type, starts_at")
        .eq("organization_id", organizationId)
        .eq("case_id", caseId)
        .gte("starts_at", nowIso)
        .order("starts_at", { ascending: true })
        .limit(10),
      supabase
        .from("publications")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("case_id", caseId),
      supabase
        .from("proposals")
        .select("id, number, title, status, fixed_value_cents, currency, created_at")
        .eq("organization_id", organizationId)
        .eq("case_id", caseId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);
    const taskRows = (tasks.data ?? []) as Array<{ due_date: string | null }>;
    const overdue = taskRows.filter(
      (t) => t.due_date && new Date(t.due_date).getTime() < Date.now(),
    ).length;
    return {
      documentos: {
        escopo: documentLabel,
        total: docs.length,
        legiveis: ready.length,
        em_processamento: pending.length,
        com_falha: failed.length,
        nomes_base: Array.from(new Set(docs.map((d) => baseDocumentName(d.filename)))),
      },
      trechos_indexados: docs.filter((d) => contentSet.has(d.id)).reduce((n, d) => n + d.indexed_chunks, 0),
      tarefas_abertas: taskRows.length,
      tarefas_atrasadas: overdue,
      proximos_compromissos: events.data ?? [],
      publicacoes_vinculadas: pubs.count ?? 0,
      propostas: proposals.data ?? [],
    };
  }

  if (name === "read_document_pages") {
    const docs = (await fetchDocs()).filter((d) => contentSet.has(d.id));
    const wanted = args.document_id
      ? docs.filter((d) => d.id === String(args.document_id))
      : args.filename_contains
        ? docs.filter((d) =>
            d.filename.toLowerCase().includes(String(args.filename_contains).toLowerCase()),
          )
        : docs;
    if (wanted.length === 0) return { error: "Nenhum documento com leitura disponível na seleção atual." };
    const from = args.page_from != null ? num(args.page_from, 1, 1, 100_000) : null;
    const to = args.page_to != null ? num(args.page_to, from ?? 1, 1, 100_000) : null;

    const parts: Array<Record<string, unknown>> = [];
    let used = 0;
    let truncated = wanted.length > 4;
    for (const d of wanted.slice(0, 4)) {
      let q = supabase
        .from("document_chunks")
        .select("document_id, content, page_start, page_end, section_title, chunk_index, source_kind, metadata")
        .eq("organization_id", organizationId)
        .eq("case_id", caseId)
        .eq("document_id", d.id)
        .order("chunk_index", { ascending: true })
        .limit(61);
      if (from != null) q = q.gte("page_start", from);
      if (to != null) q = q.lte("page_start", to);
      const { data, error } = await q;
      if (error) return { error: "Não foi possível ler os trechos do documento selecionado." };
      const rows = ((data ?? []) as Array<{
        document_id: string;
        content: string;
        page_start: number | null;
        section_title: string | null;
        source_kind: string;
        metadata: unknown;
      }>).filter((r) => r.document_id === d.id && contentSet.has(r.document_id));
      if (rows.length > 60) truncated = true;
      const texto: string[] = [];
      const printed = new Set<number>();
      for (const r of rows.slice(0, 60)) {
        if (used >= MAX_TEXT_CHARS) break;
        const folio = verifiedFolio(r.metadata);
        const head = [
          folio != null ? `fl. ${folio} dos autos` : null,
          r.page_start != null ? `p. ${r.page_start} do PDF` : null,
          r.section_title,
        ].filter(Boolean).join(" · ");
        if (r.page_start != null) printed.add(r.page_start);
        const body = r.content.slice(0, Math.max(0, MAX_TEXT_CHARS - used));
        if (body.length !== r.content.length) truncated = true;
        used += body.length;
        texto.push(head ? `[${head}]\n${body}` : body);
      }
      parts.push({
        document_id: d.id,
        documento: baseDocumentName(d.filename),
        parte: d.part_index,
        status_leitura: d.processing_status,
        paginas_retornadas: printed.size,
        trechos_retornados: texto.length,
        texto: texto.join("\n\n"),
      });
      if (used >= MAX_TEXT_CHARS) break;
    }
    return { escopo: documentLabel, truncado: truncated || used >= MAX_TEXT_CHARS, documentos: parts };
  }

  if (name === "list_image_pages") {
    const limit = num(args.limit, 40, 1, 200);
    const docs = await fetchDocs();
    const byId = new Map(docs.map((d) => [d.id, d]));
    if (!docs.length) return { total: 0, escopo: documentLabel, paginas: [] };
    let query = supabase
      .from("document_image_pages")
      .select("document_id, page_number, label, description")
      .eq("organization_id", organizationId)
      .eq("case_id", caseId)
      .in("document_id", docs.map((d) => d.id))
      .order("page_number", { ascending: true })
      .limit(limit);
    const docId = String(args.document_id ?? "").trim();
    if (docId && !byId.has(docId)) return { error: "Documento fora da seleção atual." };
    if (docId) query = query.eq("document_id", docId);
    const contains = String(args.contains ?? "").trim();
    if (contains) {
      const safe = contains.replace(/[%_,()\\*"]/g, "").slice(0, 200);
      query = query.or(`label.ilike.%${safe}%,description.ilike.%${safe}%`);
    }
    const { data, error } = await query;
    if (error) return { error: error.message };
    const rows = (data ?? []) as Array<{
      document_id: string;
      page_number: number;
      label: string;
      description: string;
    }>;
    const allowedRows = rows.filter((r) => byId.has(r.document_id) && (!docId || r.document_id === docId));
    return {
      total: allowedRows.length,
      escopo: documentLabel,
      observacao:
        "Estas páginas não têm texto próprio; o tipo foi identificado visualmente. A transcrição completa só é feita quando o usuário pede a leitura da imagem.",
      paginas: allowedRows.map((r) => {
        const d = byId.get(r.document_id);
        return {
          document_id: r.document_id,
          documento: d ? baseDocumentName(d.filename) : "documento",
          parte: d?.part_index ?? null,
          pagina: r.page_number,
          tipo: r.label,
          descricao: r.description,
        };
      }),
    };
  }

  if (name === "search_case_documents") {
    const term = String(args.term ?? "").trim().slice(0, 200);
    if (!term) return { error: "Informe o termo a localizar." };
    const limit = num(args.limit, 10, 1, 30);
    const docs = (await fetchDocs()).filter((d) => contentSet.has(d.id));
    const byId = new Map(docs.map((d) => [d.id, d]));
    if (!docs.length) return { termo: term, ocorrencias: 0, escopo: documentLabel, resultados: [] };
    const { data, error } = await supabase
      .from("document_chunks")
      .select("document_id, content, page_start, section_title, metadata")
      .eq("organization_id", organizationId)
      .eq("case_id", caseId)
      .in("document_id", docs.map((d) => d.id))
      .ilike("content", "%" + term.replace(/[\\%_]/g, "\\$&") + "%")
      .limit(limit);
    if (error) return { error: error.message };
    const rows = (data ?? []) as Array<{
      document_id: string;
      content: string;
      page_start: number | null;
      section_title: string | null;
      metadata: unknown;
    }>;
    const allowedRows = rows.filter((r) => byId.has(r.document_id));
    return {
      termo: term,
      escopo: documentLabel,
      ocorrencias: allowedRows.length,
      resultados: allowedRows.map((r) => {
        const d = byId.get(r.document_id);
        const i = r.content.toLowerCase().indexOf(term.toLowerCase());
        const start = Math.max(0, i - 200);
        return {
          document_id: r.document_id,
          documento: d ? baseDocumentName(d.filename) : "documento",
          parte: d?.part_index ?? null,
          pagina: r.page_start,
          folha_verificada: verifiedFolio(r.metadata),
          secao: r.section_title,
          trecho: r.content.slice(start, start + 600),
        };
      }),
    };
  }

  if (name === "list_case_publications") {
    const limit = num(args.limit, 10, 1, 25);
    const { data: caseRow } = await supabase
      .from("cases")
      .select("case_number")
      .eq("organization_id", organizationId)
      .eq("id", caseId)
      .maybeSingle();
    const cnj = (caseRow?.case_number ?? "").replace(/\D/g, "");
    const { data } = await supabase
      .from("publications")
      .select(
        "id, source, tribunal, orgao, publication_date, captured_at, cnj, snippet, url_original, status, case_id",
      )
      .eq("organization_id", organizationId)
      .order("captured_at", { ascending: false })
      .limit(80);
    const rows = (data ?? []) as Array<{ case_id: string | null; cnj: string | null }>;
    const filtered = rows
      .filter(
        (r) => r.case_id === caseId || (cnj && (r.cnj ?? "").replace(/\D/g, "") === cnj),
      )
      .slice(0, limit);
    return { total: filtered.length, publicacoes: filtered };
  }

  if (name === "find_cases") {
    const query = String(args.query ?? "").trim();
    if (!query) return { error: "Informe o texto a procurar." };
    const limit = num(args.limit, 8, 1, 20);
    const safe = query.replace(/[%_,]/g, " ").trim();
    const { data, error } = await supabase
      .from("cases")
      .select(
        "id, title, case_number, client_name, assisted_party_name, status, case_type, jurisdiction, created_at",
      )
      .eq("organization_id", organizationId)
      .or(
        [
          `title.ilike.%${safe}%`,
          `case_number.ilike.%${safe}%`,
          `client_name.ilike.%${safe}%`,
          `assisted_party_name.ilike.%${safe}%`,
        ].join(","),
      )
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return { error: error.message };
    return { total: (data ?? []).length, casos: data ?? [] };
  }

  return { error: `Tool de banco desconhecida: ${name}` };
}
