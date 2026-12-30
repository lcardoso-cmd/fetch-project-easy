import { expect, it } from "vitest";
import { proposalFromFields } from "./proposal-template";
it("monta a proposta apenas com dados preenchidos e preserva valores e linhas", () => {
  const html = proposalFromFields({
    client_name: "A & B",
    fees: "R$ 1.230,10",
    scope: "Entrega 1\nEntrega 2",
    matter: "<script>teste</script>",
    success_fee: " ",
  });
  expect(html).toContain("A &amp; B");
  expect(html).toContain("R$ 1.230,10");
  expect(html).toContain("Entrega 1<br>Entrega 2");
  expect(html).not.toMatch(/<script>|Êxito|Parte contrária|Responsáveis|Prazo/);
  expect(proposalFromFields({})).toBe("");
});
