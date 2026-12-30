import { djenQuery, requestDjen } from "./djen-page";
export async function findDjenCases(oab: string, days: number, end: string, page: number) {
  try {
    return await requestDjen(djenQuery(oab, days, end, page));
  } catch (error) {
    if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError"))
      throw new Error("O DJEN não respondeu. Aguarde um momento e tente novamente.");
    throw error;
  }
}
