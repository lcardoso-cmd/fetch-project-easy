// Execução manual no servidor do projeto. Sem acessar perfis, salvar conteúdo ou publicar.
// Uma consulta pública por inscrição de exemplo. As duas gerações sintéticas são opcionais.
import { findDjenCases } from "../src/lib/publications/radar.server";
import { brDate } from "../src/lib/publications/radar";

const report: Record<string, unknown> = {};
try {
  const result = await findDjenCases("123456/SP", 30, brDate(), 1);
  report.djen = {
    returned: result.items.length,
    excluded: result.excluded,
    confirmed: result.items.filter((i) => i.confirmed).length,
    more: result.more,
  };
} catch (e) {
  report.djen = e instanceof Error ? e.message : "indisponível";
  process.exitCode = 1;
}
if (process.argv.includes("--text")) {
  const { writeMarketing, writeProposal } = await import("../src/lib/commercial-writing.server");
  const options = { maxRetries: 0, noFallback: true, maxTokens: 2100 };
  try {
    const { content } = await writeMarketing(
      {
        topic: "Organização de documentos em pastas digitais",
        format: "post-linkedin",
        audience: "pequenas empresas",
        tone: "educativo",
      },
      options,
    );
    report.marketing = { length: content.length, topic: /document/i.test(content) };
  } catch {
    report.marketing = false;
    process.exitCode = 1;
  }
  try {
    const { content } = await writeProposal(
      {
        client_name: "Cliente Exemplo",
        client_document: "",
        client_address: "",
        client_city_state: "",
        counterparty_name: "",
        counterparty_document: "",
        counterparty_address: "",
        counterparty_city_state: "",
        counterparty_lawyer: "",
        matter: "Revisão de contrato fictício",
        scope: "Leitura do contrato e entrega de nota técnica",
        fees: "R$ 1.230,00",
        success_fee: "",
        deadline: "10 dias úteis",
        firm_name: "",
        firm_practice_areas: "",
        firm_address: "",
        firm_phone: "",
        firm_email: "",
        lawyer_name: "",
        lawyer_title: "",
        tone: "formal",
      },
      options,
    );
    report.proposal = {
      length: content.length,
      fee: /1\.?230,00/.test(content),
      client: /Cliente Exemplo/i.test(content),
      html: /<p[ >]/.test(content),
    };
  } catch {
    report.proposal = false;
    process.exitCode = 1;
  }
}
console.log(JSON.stringify(report));
