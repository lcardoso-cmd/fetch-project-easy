type Fields = Partial<
  Record<
    | "client_name"
    | "client_document"
    | "client_address"
    | "client_city_state"
    | "matter"
    | "scope"
    | "fees"
    | "success_fee"
    | "deadline"
    | "firm_name"
    | "lawyer_name"
    | "lawyer_title"
    | "firm_email"
    | "firm_phone"
    | "firm_address"
    | "counterparty_name"
    | "counterparty_document"
    | "counterparty_lawyer"
    | "counterparty_address"
    | "counterparty_city_state"
    | "firm_practice_areas",
    string
  >
>;
function escapeText(v: string) {
  return v
    .trim()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r?\n/g, "<br>");
}
export function proposalFromFields(f: Fields) {
  const section = (heading: string, fields: [string, string | undefined][]) => {
    const body = fields
      .filter(([, v]) => v?.trim())
      .map(
        ([label, v]) =>
          "<p>" + (label ? "<strong>" + label + "</strong> " : "") + escapeText(v!) + "</p>",
      )
      .join("");
    return body ? "<h2>" + heading + "</h2>" + body : "";
  };
  return [
    section("Cliente", [
      ["", f.client_name],
      ["CPF ou CNPJ", f.client_document],
      ["", f.client_address],
      ["", f.client_city_state],
    ]),
    section("Parte contrária", [
      ["", f.counterparty_name],
      ["CPF ou CNPJ", f.counterparty_document],
      ["", f.counterparty_address],
      ["", f.counterparty_city_state],
      ["Advogado", f.counterparty_lawyer],
    ]),
    section("Objeto", [["", f.matter]]),
    section("Escopo dos serviços", [["", f.scope]]),
    section("Honorários", [
      ["", f.fees],
      ["Êxito", f.success_fee],
    ]),
    section("Prazo", [["", f.deadline]]),
    section("Responsáveis", [
      ["", f.firm_name],
      ["", f.firm_practice_areas],
      ["", f.lawyer_name],
      ["", f.lawyer_title],
      ["", f.firm_address],
      ["", f.firm_phone],
      ["", f.firm_email],
    ]),
  ].join("");
}
