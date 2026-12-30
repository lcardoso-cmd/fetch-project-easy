import { getCookie, setCookie } from "@tanstack/react-start/server";

// Preferência local. Só pode selecionar uma das associações ativas lidas no servidor.
export function currentOffice<T extends { organization_id: string }>(rows: T[], userId: string) {
  const wanted = getCookie("jm-office-" + userId);
  return rows.find((row) => row.organization_id === wanted) ?? rows[0] ?? null;
}

export function rememberOffice(userId: string, officeId: string) {
  setCookie("jm-office-" + userId, officeId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    maxAge: 60 * 60 * 24 * 30,
  });
}
