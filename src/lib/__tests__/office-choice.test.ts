import { describe, expect, it } from "vitest";
import { currentOffice, officePreferenceFromCookie } from "../office-choice";

describe("seleção de escritório", () => {
  const rows = [{ organization_id: "org-a" }, { organization_id: "org-b" }];

  it("seleciona somente uma associação ativa indicada pelo cookie", () => {
    expect(currentOffice(rows, "org-b")?.organization_id).toBe("org-b");
  });

  it("usa a primeira associação quando a preferência não é válida", () => {
    expect(currentOffice(rows, "org-inexistente")?.organization_id).toBe("org-a");
  });

  it("lê apenas o cookie do usuário e ignora valores malformados", () => {
    expect(officePreferenceFromCookie("outro=x; jm-office-user-1=org-b", "user-1")).toBe("org-b");
    expect(officePreferenceFromCookie("jm-office-user-2=org-b", "user-1")).toBeUndefined();
    expect(officePreferenceFromCookie("jm-office-user-1=%", "user-1")).toBeUndefined();
  });
});
