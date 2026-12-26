import { button, expect, test } from "../fixtures.js";

test("what is described is found, and opens", async ({ page, office: _ }) => {
  await page.goto("/services/new");
  await page.getByLabel("Cliente", { exact: true }).fill("Antônio");
  await page.getByLabel("Veículo", { exact: true }).fill("Gol");
  await page.getByRole("switch", { name: "Valor fechado" }).click();
  await page.getByLabel("Valor acordado").pressSequentially("60000");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  const service = page.url();

  await page.goto("/capture");
  await page
    .getByPlaceholder("Texto ou mensagem (opcional)")
    .fill("encontre o guincho do Gol do Antônio");
  await button(page, "Processar").click();
  await expect(page.getByText("1 resultado", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Guincho/ }).click();
  await expect(page).toHaveURL(service);
});

test("the filters of the history say what they are", async ({
  page,
  office: _,
}) => {
  await page.goto("/history");
  await expect(page.getByText("Joana Dona cadastrou a empresa")).toBeVisible();
  const isPhone = await button(page, /^Filtros/).count();
  if (isPhone) await button(page, /^Filtros/).click();
  await button(page, /^Área/).click();
  await page.getByText("Convites, níveis de acesso e remoção de usuários.").click();
  // Only what can happen there
  await button(page, /^Ação/).click();
  await expect(page.getByText("Convite", { exact: true })).toBeVisible();
  await expect(page.getByText("Exportação", { exact: true })).toBeHidden();
  await page.getByText("Convite", { exact: true }).click();
  if (isPhone) await button(page, /^Exibir/).click();
  await expect(page.getByText(/^0 registros?$/)).toBeVisible();
  await expect(page.getByText("Joana Dona cadastrou a empresa")).toBeHidden();
  if (isPhone) {
    await button(page, "Remover filtro: Convite").click();
    await button(page, "Remover filtro: Equipe").click();
  } else await button(page, "Limpar filtros").click();
  await expect(page.getByText("Joana Dona cadastrou a empresa")).toBeVisible();
});
