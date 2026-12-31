import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { djenQuery, parseDjenPage, radarProvenance } from "./djen-page";
import { djenDateLabel, groupNotices, parseOab, toRadarItem } from "./radar";
import { buildRadarWorkbook } from "./radar-export";

describe("Exportação do Radar DJEN", () => {
  it("preserva a disponibilização e origem, sinaliza fonte ausente e cobertura parcial", () => {
    const reg = parseOab("123/RJ")!;
    const query = djenQuery(reg.key, 7, "2024-03-01", 2);
    const base = {
      numero_processo: "0000123-00.2024.0.00.0001",
      siglaTribunal: "TJRJ",
      destinatarioadvogados: [{ advogado: { numero_oab: "123", uf_oab: "RJ" } }],
    };
    const first = { ...base, id: 1, data_disponibilizacao: "2024-02-29", hash: "abcdefgh123" };
    const second = { ...base, id: 2, data_disponibilizacao: "2024-03-01", link: "https://third-party.invalid/" };
    const result = parseDjenPage({ items: [first, second], count: 201 }, query, true);
    expect(result.more).toBe(true);
    const local = [{ filename: "qa-p2.json", result }];
    const provenances = radarProvenance([], local);
    const workbook = buildRadarWorkbook({
      groups: groupNotices(result.items),
      existing: new Map(),
      provenances,
      range: query.range,
      partial: true,
    });
    // Exercita a geração real e a reabertura da planilha, sem acesso à rede.
    const copy = XLSX.read(XLSX.write(workbook, { bookType: "xlsx", type: "array" }), { type: "array" });
    expect(copy.SheetNames).toEqual(["Radar", "Comunicações", "Leitura"]);
    const summary = XLSX.utils.sheet_to_json<Record<string, unknown>>(copy.Sheets.Radar)[0];
    expect(summary[djenDateLabel]).toBe("2024-03-01");
    expect(summary).not.toHaveProperty("Data");
    expect(summary.Origem).toContain("qa-p2.json");
    const items = XLSX.utils.sheet_to_json<Record<string, unknown>>(copy.Sheets["Comunicações"]);
    expect(items.find((n) => n.Comunicação === "1")).toMatchObject({
      [djenDateLabel]: "2024-02-29",
      Origem: "Arquivo local qa-p2.json · p. 2 informada pelo usuário",
      "Fonte indicada (não verificada)": "https://comunicaapi.pje.jus.br/api/v1/comunicacao/abcdefgh123/certidao",
    });
    expect(items.find((n) => n.Comunicação === "2")).toMatchObject({
      [djenDateLabel]: "2024-03-01",
      "Fonte indicada (não verificada)": expect.stringContaining("Sem link individual"),
    });
    expect(toRadarItem(second, reg, query.range)?.link).toBeNull();
    const notes = XLSX.utils.sheet_to_json<{ Critério: string; Observação: string }>(copy.Sheets.Leitura);
    expect(notes.find((r) => r.Critério === "Datas")?.Observação).toMatch(/não a data legal da publicação nem o início de um prazo processual/);
    expect(notes.find((r) => r.Critério === "Cobertura")?.Observação).toMatch(/parcial ou não demonstrada/);
    expect(notes.find((r) => r.Critério === "Fonte")?.Observação).toMatch(/não comprova conferência/);
  });
});
