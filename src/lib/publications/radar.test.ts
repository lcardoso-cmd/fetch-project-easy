import { appendLocalDjenPage, djenQuery, parseDjenPage, radarProvenance } from "./djen-page";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  brDate,
  displayCnj,
  exactCnj,
  groupNotices,
  parseOab,
  period,
  radarNoticeKey,
  toRadarItem,
} from "./radar";
import { findDjenCases } from "./radar.server";
import { fetchFromDJEN } from "./sources/djen";
const range = period("2024-03-01", 7),
  reg = parseOab("0123/RJ")!;
const row = {
  id: 1,
  data_disponibilizacao: "2024-02-29",
  numero_processo: "0000123-00.2024.0.00.0001",
  texto: "<b>Publicação</b>",
  destinatarioadvogados: [{ advogado: { numero_oab: "123", uf_oab: "RJ" } }],
};
afterEach(() => vi.unstubAllGlobals());
describe("Radar de processos", () => {
  it("exige número e UF inequívocos", () => {
    for (const v of ["OAB/RJ 0.123", "RJ0123", "0123/rj", "0123-RJ"])
      expect(parseOab(v)).toEqual(reg);
    for (const v of ["123", "123/XP", "000/RJ", "1/RJ 2/SP", "12345678/SP"])
      expect(parseOab(v)).toBeNull();
    expect(parseOab("123/SP", "RJ")).toBeNull();
  });
  it("respeita o dia em Brasília e o intervalo inclusivo", () => {
    expect(brDate(0, new Date("2024-03-01T02:59:00Z"))).toBe("2024-02-29");
    expect(range.start).toBe("2024-02-24");
    expect(() => period("2024-02-31", 7)).toThrow();
    expect(() => period("2024-01-03", 60)).toThrow();
  });
  it("não completa número truncado nem junta processos de mesmo sufixo", () => {
    expect(exactCnj(row.numero_processo.slice(1))).toBeNull();
    expect(displayCnj(exactCnj(row.numero_processo)!)).toBe(row.numero_processo);
    const a = toRadarItem(row, reg, range)!;
    expect(a.confirmed).toBe(true);
    expect(a.snippet).toBe("Publicação");
    expect(
      groupNotices([a, a, { ...a, id: "2" }, { ...a, id: "3", cnj: "1" + a.cnj.slice(1) }]).map(
        (g) => g.notices.length,
      ),
    ).toEqual([2, 1]);
  });
  it("exclui outra UF e outra data, sinaliza inscrição não confirmada e recusa links externos", () => {
    expect(toRadarItem(row, parseOab("123/SP")!, range)).toBeNull();
    expect(toRadarItem({ ...row, data_disponibilizacao: "2024-03-02" }, reg, range)).toBeNull();
    expect(
      toRadarItem(
        { ...row, destinatarioadvogados: [], link: "https://pje.jus.br.example.org/" },
        reg,
        range,
      ),
    ).toMatchObject({ link: null, confirmed: false });
  });
  it("envia os filtros ao DJEN, preserva o zero e sinaliza outra página", async () => {
    const stub = vi.fn(async (_url: string) => Response.json({ items: [row], count: 201 }));
    vi.stubGlobal("fetch", stub);
    const page = await findDjenCases(reg.key, 7, range.end, 2);
    const url = new URL(stub.mock.calls[0][0]);
    expect(url.hostname).toBe("comunicaapi.pje.jus.br");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      numeroOab: "0123",
      ufOab: "RJ",
      pagina: "2",
      dataDisponibilizacaoInicio: range.start,
      dataDisponibilizacaoFim: range.end,
    });
    expect(page.more).toBe(true);
    expect(page.items).toHaveLength(1);
  });
  it("distingue indisponibilidade, limitação e zero resultados", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 429 }));
    await expect(findDjenCases(reg.key, 7, range.end, 1)).rejects.toThrow(/limite/);
    vi.stubGlobal("fetch", async () => Response.json({ status: "erro" }));
    await expect(findDjenCases(reg.key, 7, range.end, 1)).rejects.toThrow(/válida/);
    expect((await fetchFromDJEN({ numeroOab: reg.key })).ok).toBe(false);
    vi.stubGlobal("fetch", async () => Response.json({ items: [], count: 0 }));
    expect(await findDjenCases(reg.key, 7, range.end, 1)).toMatchObject({
      items: [],
      more: false,
      total: 0,
    });
  });
});

it("ao ler um arquivo local aceita apenas publicações da inscrição cadastrada", () => {
  const query = djenQuery(reg.key, 7, range.end, 1);
  const page = parseDjenPage(
    {
      items: [
        null,
        row,
        { ...row, id: 2, destinatarioadvogados: null },
        { ...row, id: 3, siglaTribunal: {} },
        { ...row, id: 4, destinatarioadvogados: [{ numero_oab: 123, uf_oab: "SP" }] },
      ],
    },
    query,
    true,
  );
  expect(page.items.map((i) => i.id)).toEqual(["1"]);
  expect(page.excluded).toBe(4);
  expect(() => parseDjenPage({ items: [], count: 2 }, query)).toThrow(/não enviou/);
});

describe("Radar: arquivos locais por página", () => {
  it("acumula páginas sem perder resultados, diferencia página declarada e informada e deduplica", () => {
    const p1 = parseDjenPage(
      { items: [row], count: 201, pagina: 1 },
      djenQuery(reg.key, 7, range.end, 1),
      true,
    );
    const p2 = parseDjenPage(
      { items: [row, { ...row, id: 2, numero_processo: "1000123-00.2024.0.00.0001" }], count: 201 },
      djenQuery(reg.key, 7, range.end, 2),
      true,
    );
    const a = appendLocalDjenPage([], { filename: "p1.json", result: p1 });
    const b = appendLocalDjenPage(a, { filename: "p2.json", result: p2 });
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(2);
    expect(appendLocalDjenPage(b, { filename: "copia-p1.json", result: p1 })).toBe(b);
    const groups = groupNotices(b.flatMap((p) => p.result.items));
    expect(groups).toHaveLength(2);
    expect(groups[0].notices).toHaveLength(1);
    const prov = radarProvenance([], b);
    expect([...prov.get(radarNoticeKey(p1.items[0]))!]).toEqual([
      "Arquivo local p1.json · p. 1 declarada no arquivo",
      "Arquivo local p2.json · p. 2 informada pelo usuário",
    ]);
    expect(p2.more).toBe(true);
  });
  it("não aceita uma página de outra declaração nem inventa a página quando ausente", () => {
    expect(() =>
      parseDjenPage(
        { items: [row], count: 201, pagina: 3 },
        djenQuery(reg.key, 7, range.end, 2),
        true,
      ),
    ).toThrow(/página declarada/);
    expect(
      parseDjenPage({ items: [row] }, djenQuery(reg.key, 7, range.end, 2), true),
    ).toMatchObject({ page: 2, pageConfirmedByFile: false });
    expect(
      parseDjenPage(
        { items: [row], page: { size: 100 } },
        djenQuery(reg.key, 7, range.end, 2),
        true,
      ),
    ).toMatchObject({ page: 2, pageConfirmedByFile: false });
  });
  it("conserva publicações com mesmo ID em processos diferentes e prefere vínculo confirmado", () => {
    const confirmed = toRadarItem(row, reg, range)!;
    const uncertain = { ...confirmed, confirmed: false };
    const another = { ...confirmed, cnj: "1" + confirmed.cnj.slice(1) };
    const groups = groupNotices([uncertain, confirmed, another]);
    expect(groups).toHaveLength(2);
    expect(groups[0].confirmed).toBe(true);
    expect(groups[0].notices).toHaveLength(1);
    const live = parseDjenPage({ items: [row] }, djenQuery(reg.key, 7, range.end, 1));
    const local = parseDjenPage(
      { items: [row], page: 2 },
      djenQuery(reg.key, 7, range.end, 2),
      true,
    );
    expect(
      [...radarProvenance([live], [{ filename: "p2.json", result: local }]).values()][0],
    ).toEqual(
      new Set(["DJEN consultado · p. 1", "Arquivo local p2.json · p. 2 declarada no arquivo"]),
    );
  });
});
