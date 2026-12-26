import { button, expect, test } from "../fixtures.js";

test("what the AI used in the month is seen, and where it went", async ({
  page,
  office: _,
}) => {
  await page.goto("/usage");
  await expect(page.getByText("Nenhum uso neste mês")).toBeVisible();
  await page.goto("/capture");
  await page
    .getByPlaceholder("Texto ou mensagem (opcional)")
    .fill("a página de hoje");
  await button(page, "Processar").click();
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  // From what is left, where it is spent
  await button(page, "29 créditos").click();
  await button(page, "Ver consumo").click();
  await expect(page).toHaveURL(/usage/);
  await expect(page.getByText("Por tipo de uso")).toBeVisible();
  await expect(page.getByText("1 uso", { exact: false }).first()).toBeVisible();
  await button(page, "Mês anterior").click();
  await expect(page.getByText("Nenhum uso neste mês")).toBeVisible();
});
