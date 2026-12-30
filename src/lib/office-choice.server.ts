import { getCookie, setCookie } from "@tanstack/react-start/server";
import { currentOffice as selectOffice } from "./office-choice";

// Preferência local. Só pode selecionar uma das associações ativas lidas no servidor.
export function currentOffice<T extends { organization_id: string }>(rows: T[], userId: string) {
  return selectOffice(rows, getCookie("jm-office-" + userId));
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
