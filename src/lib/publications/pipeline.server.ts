import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { fetchFromDJEN } from "./sources/djen";
import { exactCnj, displayCnj, parseOab } from "./radar";
import {
  publicationHash,
  makeSnippet,
  stripAccents,
  nameVariants,
  contentMatchesAnyVariant,
  type NormalizedPublication,
} from "./normalize";

type TermRow = Database["public"]["Tables"]["monitoring_terms"]["Row"];

/**
 * Roda o pipeline de captura para 1 termo.
 * Usa exclusivamente o DJEN, sem serviços pagos de busca.
 * Grava publicações + matches + fetch_log e retorna contagens.
 */
export async function runPipelineForTerm(
  supabase: SupabaseClient<Database>,
  term: TermRow,
): Promise<{ captured: number; matched: number; sourcesTried: string[] }> {
  const sourcesTried: string[] = [];
  const collected: Array<{
    pub: NormalizedPublication;
    matchedField: string;
    matchedSnippet: string;
  }> = [];
  const seenHashes = new Set<string>();

  // Para parte/advogado: gerar variações do nome uma vez.
  const variants =
    term.kind === "parte" || term.kind === "advogado" ? nameVariants(term.value) : [];

  // 1) DJEN — para nomes, iterar variações principais (limitado a 4 para custo)
  sourcesTried.push("djen");
  const djenQueries = variants.length > 0 ? variants.slice(0, 4) : [null];
  let succeeded = false;
  let djenTotal = 0;
  let djenLastStatus: number | undefined;
  let djenLastError: string | undefined;
  let djenLatency = 0;

  for (const variant of djenQueries) {
    const djen = await tryDjen(term, variant);
    djenLastStatus = djen.httpStatus;
    djenLastError = djen.error;
    djenLatency += djen.latencyMs;
    if (!djen.ok) continue;
    succeeded = true;
    for (const p of djen.publications) {
      const h = publicationHash(p);
      if (seenHashes.has(h)) continue;
      // Se variante veio de nome, validar por regex de palavra inteira
      if (variants.length > 0) {
        const matched = contentMatchesAnyVariant(p.content, variants);
        if (!matched) continue;
      }
      seenHashes.add(h);
      djenTotal++;
      collected.push({
        pub: p,
        matchedField: matchedFieldFor(term),
        matchedSnippet: makeSnippet(p.content),
      });
    }
  }
  await logFetch(
    supabase,
    term,
    "djen",
    succeeded,
    djenLastStatus,
    djenLatency,
    djenTotal,
    djenLastError,
  );

  if (!succeeded) throw new Error("Consulta ao DJEN indisponível.");
  if (collected.length === 0) {
    await supabase
      .from("monitoring_terms")
      .update({ last_run_at: new Date().toISOString() })
      .eq("id", term.id);
    return { captured: 0, matched: 0, sourcesTried };
  }

  // Persistir com dedupe por (organization_id, hash)
  let captured = 0;
  for (const { pub, matchedField, matchedSnippet } of collected) {
    const hash = publicationHash(pub);

    // Tentar auto-vincular a caso pelo CNJ
    const cnj = exactCnj(pub.cnj);
    let caseId: string | null = term.case_id;
    if (cnj) {
      const { data: matches, error } = await supabase
        .from("cases")
        .select("id")
        .eq("organization_id", term.organization_id)
        .in("case_number", [cnj, displayCnj(cnj)])
        .limit(2);
      if (error) throw error;
      caseId = matches?.length === 1 ? matches[0].id : null;
    }

    const { data: inserted, error } = await supabase
      .from("publications")
      .upsert(
        {
          organization_id: term.organization_id,
          created_by_user_id: term.created_by_user_id,
          source: pub.source,
          external_id: pub.external_id,
          tribunal: pub.tribunal,
          orgao: pub.orgao,
          publication_date: pub.publication_date,
          cnj: pub.cnj,
          content: pub.content,
          snippet: makeSnippet(pub.content),
          url_original: pub.url_original,
          hash,
          status: "new",
          case_id: caseId,
        },
        { onConflict: "organization_id,hash", ignoreDuplicates: true },
      )
      .select("id")
      .maybeSingle();

    if (error) throw error;
    // Conflitos não devem reabrir itens lidos nem desfazer o vínculo escolhido.
    const id =
      inserted?.id ??
      (
        await supabase
          .from("publications")
          .select("id")
          .eq("organization_id", term.organization_id)
          .eq("hash", hash)
          .single()
      ).data?.id;
    if (!id) throw new Error("Publicação indisponível no escritório.");
    if (inserted) captured++;
    const match = await supabase
      .from("publication_term_matches")
      .upsert(
        {
          publication_id: id,
          organization_id: term.organization_id,
          term_id: term.id,
          matched_field: matchedField,
          matched_snippet: matchedSnippet,
        },
        { onConflict: "publication_id,term_id", ignoreDuplicates: true },
      );
    if (match.error) throw match.error;

    // Se novo e vinculado a caso, criar tarefa com deadline
    if (inserted && caseId && term.deadline_days > 0) {
      const due = new Date();
      due.setDate(due.getDate() + term.deadline_days);
      const { data: task } = await supabase
        .from("tasks")
        .insert({
          organization_id: term.organization_id,
          created_by_user_id: term.created_by_user_id,
          case_id: caseId,
          title: `Lembrete interno · ${pub.tribunal ?? "tribunal"} — ${makeSnippet(pub.content, 80)}`,
          description: "Dias corridos desde a coleta. Confira separadamente o prazo processual.\n"+pub.content.slice(0, 1880),
          status: "pending",
          priority: "high",
          due_date: due.toISOString(),
          assigned_to_user_id: term.responsible_user_id ?? term.created_by_user_id,
        })
        .select("id")
        .single();
      if (task?.id) {
        await supabase.from("publications").update({ task_id: task.id }).eq("id", inserted.id);
      }
    }
  }

  const matched = collected.length;
  await supabase
    .from("monitoring_terms")
    .update({ last_run_at: new Date().toISOString() })
    .eq("id", term.id);

  return { captured, matched, sourcesTried };
}

function matchedFieldFor(term: TermRow): string {
  return term.kind;
}

async function tryDjen(term: TermRow, variantOverride?: string | null) {
  const base = { itensPorPagina: 100 as number };
  if (term.kind === "oab") {
    const reg = parseOab(term.value, term.uf);
    if (!reg) throw new Error("OAB sem UF ou inválida.");
    return fetchFromDJEN({ ...base, numeroOab: reg.key });
  }
  if (term.kind === "advogado")
    return fetchFromDJEN({ ...base, nomeAdvogado: variantOverride ?? term.value });
  if (term.kind === "parte")
    return fetchFromDJEN({ ...base, nomeParte: variantOverride ?? term.value });
  if (term.kind === "cnj") return fetchFromDJEN({ ...base, numeroProcesso: term.value });
  return { ok: false, latencyMs: 0, error: "kind desconhecido", publications: [] };
}

async function logFetch(
  supabase: SupabaseClient<Database>,
  term: TermRow,
  source: string,
  ok: boolean,
  httpStatus: number | undefined,
  latencyMs: number,
  results: number,
  error?: string,
  costUsd = 0,
) {
  await supabase.from("publication_fetch_log").insert({
    organization_id: term.organization_id,
    created_by_user_id: term.created_by_user_id,
    term_id: term.id,
    source,
    ok,
    http_status: httpStatus ?? null,
    latency_ms: latencyMs,
    results_count: results,
    error: error ?? null,
    cost_usd: costUsd,
  });
}

/** Uso apenas em busca ampla textual do feed. */
export function contentMatchesTerm(content: string, term: TermRow): boolean {
  const c = stripAccents(content);
  const v = stripAccents(term.value);
  return c.includes(v);
}
