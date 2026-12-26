import { button, choose, expect, test } from "../fixtures.js";

test("a company makes its own form, with its own price", async ({
  page,
  office: _,
}) => {
  await page.goto("/settings");
  await button(page, "Novo tipo de serviço").click();
  await page.getByLabel("Nome do tipo de serviço").fill("Lavagem");

  const add = async (name: string, type: string, usual?: string) => {
    await button(page, "Adicionar campo").click();
    await page.getByLabel("Nome do campo").last().fill(name);
    await choose(page, "O que se escreve nele", type);
    if (usual) await page.getByLabel("Valor de costume").fill(usual);
  };
  await add("Tamanho", "Texto");
  await add("Preço da lavagem", "Valor em", "80");
  await add("Desconto", "Número");

  await button(page, "Adicionar linha").click();
  await page.getByLabel("Nome da linha").fill("Lavagem");
  await choose(page, "Campo com o valor", "Preço da lavagem");
  await button(page, "Adicionar linha").click();
  await page.getByLabel("Nome da linha").last().fill("Desconto");
  await choose(page, "Tipo de conta", "Porcentagem");
  await choose(page, "Campo com a porcentagem", "Desconto");
  await page
    .getByRole("switch", { name: "Descontar em vez de somar" })
    .last()
    .click();
  // The price can be tried before saving
  await page.getByLabel("Desconto", { exact: true }).fill("10");
  await expect(page.getByTestId("total")).toHaveText(/72,00/);
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/settings$/);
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
