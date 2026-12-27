import { button, either, expect, test } from "../fixtures.js";

test("a photo becomes services that are only saved after someone looks", async ({
  page,
  office: _,
}) => {
  await page.goto("/capture");
  const chooser = page.waitForEvent("filechooser");
  await button(page, either("Escolher fotos", "Selecionar fotos")).click();
  await (await chooser).setFiles("notebook.png");
  await button(page, either("Ler e preencher", "Processar")).click();
  await expect(page.getByText(/3 (para conferir|registros? para revisão)/)).toBeVisible();
  // The first reading had a wrong digit, which the total showed
  await expect(page.getByText(/1\.250,00/)).toBeVisible();
  await expect(page.getByText(/(Está|total) escrito (é )?R\$.284,00/)).toBeVisible();
  await button(page, either("Salvar os 2 que bateram", "Salvar 2 conferidos")).click();
  await expect(page.getByText(/1 (para conferir|registros? para revisão)/)).toBeVisible();

  await page.goto("/services");
  await expect(page.getByText("ABC1D23")).toBeVisible();
  await expect(page.getByText("BRA2E19")).toBeHidden();
});

test("the assistant looks at the data of the company", async ({
  page,
  office: _,
}) => {
  await page.goto("/assistant");
  // In the version before the star it is only the question
  await page.getByRole("button", { name: "Qual é a receita deste mês?" }).click();
  await expect(page.getByText("Aqui está o que encontrei.")).toBeVisible();
  await expect(page.getByText(/(Consultou|Fontes): resumo do mês/)).toBeVisible();
});
