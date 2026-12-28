import { button, expect, test } from "../fixtures.js";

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
