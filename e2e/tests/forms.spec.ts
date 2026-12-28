import { button, choose, either, expect, test } from "../fixtures.js";

test("a company makes its own form, with its own price", async ({
  page,
  office: _,
}) => {
  await page.goto("/settings/forms");
  await button(page, "Novo tipo de serviço").click();
  await page.getByLabel(either("Nome do tipo de serviço", "Nome")).fill("Lavagem");

  const add = async (name: string, type: string, usual?: string) => {
    await button(page, "Adicionar campo").click();
    await page.getByLabel("Nome do campo").last().fill(name);
    await choose(page, "(?:O que se escreve nele|Tipo do campo)", type);
    if (usual) await page.getByLabel(either("Valor de costume", "Valor padrão")).fill(usual);
  };
  await add("Tamanho", "Texto");
  await add("Preço da lavagem", "(?:Valor em|Valor monetário)", "80");
  await add("Desconto", "Número");

  await button(page, either("Adicionar linha", "Adicionar item")).click();
  await page.getByLabel(/^(Nome da linha|Nome do item)/).fill("Lavagem");
  await choose(page, "(?:Campo com o valor|Campo do valor)", "Preço da lavagem");
  await button(page, either("Adicionar linha", "Adicionar item")).click();
  await page.getByLabel(/^(Nome da linha|Nome do item)/).last().fill("Desconto");
  await choose(page, "(?:Tipo de conta|Tipo de cálculo)", "Porcentagem");
  await choose(page, "(?:Campo com a porcentagem|Campo da porcentagem)", "Desconto");
  await page
    .getByRole("switch", { name: either("Descontar em vez de somar", "Aplicar como desconto") })
    .last()
    .click();
  // The price can be tried before saving
  await page.getByLabel("Desconto", { exact: true }).fill("10");
  await expect(page.getByTestId("total")).toHaveText(/72,00/);
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/settings\/forms$/);
  await expect(page.getByText("Lavagem", { exact: true })).toBeVisible();

  await page.goto("/services/new");
  await choose(page, "Tipo de serviço", "Lavagem");
  await expect(page.getByLabel("Preço da lavagem")).toHaveValue("80,00");
  await page.getByLabel("Desconto").fill("25");
  await page.getByLabel("Tamanho").fill("Grande");
  await expect(page.getByTestId("total")).toHaveText(/60,00/);
  await button(page, "Salvar").click();
  await expect(page.getByTestId("total")).toHaveText(/60,00/);
});
