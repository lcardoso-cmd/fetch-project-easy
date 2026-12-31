export const states =
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

export function parseOab(value?: string | null, uf?: string | null) {
  const raw = (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/^OAB\b[\s:/.-]*/, "")
    .replace(/\bN[º°.]?\s*/, "")
    .replace(/[ .\s]/g, "");
  const head = raw.match(/^([A-Z]{2})[/-]?(\d{1,7})$/);
  const tail = raw.match(/^(\d{1,7})[/-]?([A-Z]{2})$/);
  const state = (uf ?? "").trim().toUpperCase();
  const code = head?.[1] ?? tail?.[2] ?? state;
  const digits = head?.[2] ?? tail?.[1] ?? raw;
  if (
    !states.includes(code) ||
    (state && state !== code) ||
    !/^\d{1,7}$/.test(digits) ||
    Number(digits) === 0
  )
    return null;
  return { uf: code, number: digits, key: digits + "/" + code };
}

export function exactCnj(value?: string | null) {
  if (!value || !/^[\d.\s-]+$/.test(value)) return null;
  const d = value.replace(/\D/g, "");
  return d.length === 20 && !/^0+$/.test(d) ? d : null;
}
export function displayCnj(cnj: string) {
  return cnj.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, "$1-$2.$3.$4.$5.$6");
}

export function brDate(days = 0, instant = new Date()) {
  const date = new Date(instant.getTime() - 3 * 3600000 - days * 86400000);
  return date.toISOString().slice(0, 10);
}
export function period(end: string, days: number) {
  const t = Date.parse(end + "T00:00:00Z");
  if (
    !Number.isFinite(t) ||
    new Date(t).toISOString().slice(0, 10) !== end ||
    end > brDate() ||
    ![7, 15, 30].includes(days)
  )
    throw new Error("Selecione uma data válida até hoje.");
  return { start: new Date(t - (days - 1) * 86400000).toISOString().slice(0, 10), end };
}

type Lawyer = {
  numero_oab?: string | number;
  uf_oab?: string;
  numeroOab?: string | number;
  ufOab?: string;
};
export type Notice = {
  id?: number | string;
  numero_processo?: string;
  numeroprocessocommascara?: string;
  siglaTribunal?: string;
  nomeOrgao?: string;
  nomeClasse?: string;
  tipoComunicacao?: string;
  texto?: string;
  data_disponibilizacao?: string;
  dataDisponibilizacao?: string;
  link?: string;
  hash?: string;
  destinatarioadvogados?: Array<Lawyer & { advogado?: Lawyer }>;
};
export type RadarItem = {
  id: string;
  cnj: string;
  tribunal: string;
  orgao: string;
  classe: string;
  kind: string;
  date: string;
  snippet: string;
  link: string | null;
  confirmed: boolean;
};

export function toRadarItem(
  row: Notice,
  oab: NonNullable<ReturnType<typeof parseOab>>,
  range: { start: string; end: string },
): RadarItem | null {
  const cnj = exactCnj(row.numero_processo ?? row.numeroprocessocommascara);
  const date = (row.data_disponibilizacao ?? row.dataDisponibilizacao ?? "").slice(0, 10);
  if (!cnj || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < range.start || date > range.end)
    return null;
  const registrations = (row.destinatarioadvogados ?? [])
    .map((item) => {
      const a = item.advogado ?? item;
      return parseOab(String(a.numero_oab ?? a.numeroOab ?? ""), a.uf_oab ?? a.ufOab);
    })
    .filter(Boolean);
  const confirmed = registrations.some(
    (a) => a?.uf === oab.uf && Number(a.number) === Number(oab.number),
  );
  if (registrations.length && !confirmed) return null;
  const snippet = (row.texto ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
  let link: string | null = null;
  if (row.hash && /^[a-zA-Z0-9_-]{8,160}$/.test(row.hash))
    link = "https://comunicaapi.pje.jus.br/api/v1/comunicacao/" + row.hash + "/certidao";
  else if (row.link) {
    try {
      const url = new URL(row.link);
      if (
        url.protocol === "https:" &&
        url.hostname.endsWith(".jus.br") &&
        !url.username &&
        !url.password
      )
        link = url.href;
    } catch {
      /* o portal de consulta continua disponível */
    }
  }
  const id = String(
    row.id ?? row.hash ?? [cnj, date, row.nomeOrgao, snippet.slice(0, 80)].join("|"),
  );
  return {
    id,
    cnj,
    date,
    link,
    confirmed,
    snippet,
    tribunal: row.siglaTribunal ?? "",
    orgao: row.nomeOrgao ?? "",
    classe: row.nomeClasse ?? "",
    kind: row.tipoComunicacao ?? "Publicação",
  };
}
export const radarNoticeKey = (item: RadarItem) => item.cnj + ":" + item.id;

export function groupNotices(items: RadarItem[]) {
  const groups = new Map<string, RadarItem[]>();
  const unique = new Map<string, RadarItem>();
  for (const item of items) {
    const key = radarNoticeKey(item);
    const previous = unique.get(key);
    // Não perde a confirmação da OAB quando uma página repetida veio sem os destinatários.
    if (
      !previous ||
      (!previous.confirmed && item.confirmed) ||
      (previous.confirmed === item.confirmed && item.date > previous.date)
    )
      unique.set(key, item);
  }
  for (const item of [...unique.values()].sort((a, b) => b.date.localeCompare(a.date))) {
    const notices = groups.get(item.cnj) ?? [];
    notices.push(item);
    groups.set(item.cnj, notices);
  }
  return [...groups].map(([cnj, notices]) => ({
    cnj,
    notices,
    latest: notices[0],
    confirmed: notices.some((r) => r.confirmed),
  }));
}

/** O Radar preserva data_disponibilizacao; não deduz publicação ou prazos. */
export const djenDateLabel = "Disponibilização no DJEN";
export const djenDateNote =
  "A data exibida é de disponibilização no DJEN, não a data legal da publicação nem o início de um prazo processual. O Radar não calcula prazos (Lei nº 11.419/2006, art. 4º, §§ 3º e 4º).";
export const djenSourceNote =
  "O link indicado pela fonte, quando disponível, não comprova conferência da comunicação. Arquivos locais não são certificados pelo Radar.";
export function radarCoverageText(partial: boolean) {
  return partial
    ? "Cobertura parcial ou não demonstrada. Não é possível assegurar cobertura integral ou atualidade."
    : "Resultados retornados pela consulta. A cobertura integral e a atualidade não são certificadas.";
}
