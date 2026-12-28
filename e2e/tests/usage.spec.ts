import { button, expect, tell, test } from "../fixtures.js";

test("what the AI used in the month is seen, and where it went", async ({
  page,
  office: _,
}) => {
  await page.goto("/usage");
  await expect(page.getByText("Nenhum uso neste mês")).toBeVisible();
  await tell(page, "Qual é a receita deste mês?");
  await expect(page.getByText("Aqui está o que encontrei.")).toBeVisible();
  await page.goto("/usage");
  await expect(page.getByText("29", { exact: true })).toBeVisible();
  await expect(page.getByText("Por tipo de uso")).toBeVisible();
  await expect(page.getByText("1 uso", { exact: false }).first()).toBeVisible();
  await button(page, "Mês anterior").click();
  await expect(page.getByText("Nenhum uso neste mês")).toBeVisible();
});
