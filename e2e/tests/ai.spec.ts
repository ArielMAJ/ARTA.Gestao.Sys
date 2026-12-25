import { button, expect, test } from "../fixtures.js";

test("a photo becomes services that are only saved after someone looks", async ({
  page,
  office: _,
}) => {
  await page.goto("/capture");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Escolher fotos").click();
  await (await chooser).setFiles("notebook.png");
  await button(page, "Ler e preencher").click();
  await expect(page.getByText("3 para conferir")).toBeVisible();
  // The first reading had a wrong digit, which the total showed
  await expect(page.getByText(/1\.250,00/)).toBeVisible();
  await expect(page.getByText("Está escrito R$ 284,00")).toBeVisible();
  await button(page, "Salvar os 2 que bateram").click();
  await expect(page.getByText("1 para conferir")).toBeVisible();

  await page.goto("/services");
  await expect(page.getByText("ABC1D23")).toBeVisible();
  await expect(page.getByText("BRA2E19")).toBeHidden();
});

test("the assistant looks at the data of the company", async ({
  page,
  office: _,
}) => {
  await page.goto("/assistant");
  await button(page, "Quanto entrou este mês?").click();
  await expect(page.getByText("Aqui está o que encontrei.")).toBeVisible();
  await expect(page.getByText("Consultou: resumo do mês")).toBeVisible();
});
