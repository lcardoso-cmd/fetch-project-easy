import * as XLSX from "xlsx";
import { displayCnj, groupNotices, radarNoticeKey } from "./radar";

export const djenDateLabel = "Disponibilização no DJEN";
export const djenDateNote =
  "A data informada é de disponibilização no DJEN, não corresponde à data legal de publicação prevista na Lei nº 11.419/2006, art. 4º, §§ 3º e 4º, nem indica o início de prazo processual. O Radar não calcula prazos.";

export function radarCoverageText(partial: boolean) {
  return partial
    ? "Cobertura parcial ou não demonstrada. Não é possível assegurar cobertura integral ou atualidade."
    : "Resultados retornados pela consulta. A cobertura integral e a atualidade não são certificadas.";
}

export type RadarExportOptions = {
  groups: ReturnType<typeof groupNotices>;
  existing: ReadonlyMap<string | null, unknown>;
  provenances: ReadonlyMap<string, ReadonlySet<string>>;
  range: { start: string; end: string };
  partial: boolean;
};

const absentLink = "Sem link individual informado; confira a comunicação no DJEN.";
export const djenSourceNote =
  "A presença de um link indicado pela fonte não comprova que a comunicação foi conferida; sua ausência também não comprova verificação. Arquivos locais não são certificados pelo Radar.";

export function buildRadarWorkbook({ groups, existing, provenances, range, partial }: RadarExportOptions) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(
      groups.map((g) => ({
        Processo: displayCnj(g.cnj),
        Tribunal: g.latest.tribunal,
        Órgão: g.latest.orgao,
        [djenDateLabel]: g.latest.date,
        Publicações: g.notices.length,
        OAB: g.confirmed ? "Confirmada nos dados recebidos" : "Conferir",
        Cadastro: existing.has(g.cnj) ? "Existente" : "Novo",
        Origem: [...new Set(g.notices.flatMap((n) => [...(provenances.get(radarNoticeKey(n)) ?? [])]))].join(" | "),
      })),
    ),
    "Radar",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(
      groups.flatMap((g) =>
        g.notices.map((n) => ({
          Processo: displayCnj(g.cnj),
          Comunicação: n.id,
          Tribunal: n.tribunal,
          Órgão: n.orgao,
          [djenDateLabel]: n.date,
          Tipo: n.kind,
          OAB: n.confirmed ? "Confirmada nos dados recebidos" : "Conferir",
          Origem: [...(provenances.get(radarNoticeKey(n)) ?? [])].join(" | "),
          "Fonte indicada (não verificada)": n.link ?? absentLink,
        })),
      ),
    ),
    "Comunicações",
  );
  const notes = XLSX.utils.aoa_to_sheet([
    ["Critério", "Observação"],
    ["Datas", djenDateNote],
    ["Período de disponibilização no DJEN", range.start + " a " + range.end],
    ["Planilha Radar", "Data de disponibilização mais recente entre as comunicações exibidas por processo."],
    ["Cobertura", radarCoverageText(partial)],
    ["Fonte", djenSourceNote],
    ["Lei nº 11.419/2006", "https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2006/lei/l11419.htm"],
    ["Resolução CNJ nº 455/2022", "https://atos.cnj.jus.br/atos/detalhar/4509"],
  ]);
  notes["!cols"] = [{ wch: 40 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(workbook, notes, "Leitura");
  return workbook;
}

export function writeRadarWorkbook(options: RadarExportOptions) {
  XLSX.writeFile(buildRadarWorkbook(options), "Radar-OAB.xlsx");
}
