// Seleção pura da organização ativa; não lê cookies nem depende do servidor.
export function currentOffice<T extends { organization_id: string }>(
  rows: T[],
  wanted: string | undefined,
) {
  return rows.find((row) => row.organization_id === wanted) ?? rows[0] ?? null;
}

export function officePreferenceFromCookie(
  cookieHeader: string | null | undefined,
  userId: string,
) {
  const name = `jm-office-${userId}`;
  for (const part of (cookieHeader ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}
