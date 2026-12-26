import { button, expect, test } from "../fixtures.js";

const TEXT = "Texto ou mensagem (opcional)";

test("someone goes on while the AI reads", async ({ page, office: _ }) => {
  await page.goto("/capture");
  await page.getByPlaceholder(TEXT).fill("leia devagar");
  await button(page, "Processar").click();
  await expect(page.getByText("Processando texto")).toBeVisible();
  // More can be sent meanwhile
  await expect(
    page.getByPlaceholder(TEXT).or(button(page, "Novo envio")).first()
  ).toBeVisible();

  await page.getByText("Início").last().click();
  await expect(page.getByText("1 item em processamento")).toBeVisible();
  // It says when it is ready, wherever the person is
  await button(page, "Revisar").click();
  await expect(page).toHaveURL(/capture/);
  await expect(page.getByText("3 registros para revisão").first()).toBeVisible();
  await expect(page.getByText("Transcrição do áudio")).toBeVisible();
  await button(page, "Descartar").first().click();
  await expect(page.getByText("2 registros para revisão").first()).toBeVisible();

  // And it is still there after closing
  await page.goto("/");
  await page.getByText("2 registros para revisão").click();
  await expect(button(page, "Descartar")).toHaveCount(2);
});

test("closing the app while it reads loses nothing", async ({
  page,
  office: _,
}) => {
  await page.goto("/capture");
  await page.getByPlaceholder(TEXT).fill("leia devagar");
  await button(page, "Processar").click();
  await expect(page.getByText("Processando texto")).toBeVisible();
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByText("Processando texto")).toBeVisible();
  await expect(page.getByText("3 registros para revisão")).toBeVisible({
    timeout: 20_000,
  });
});

test("nothing to read can be thrown away", async ({ page, office: _ }) => {
  await page.goto("/capture");
  await page.getByPlaceholder(TEXT).fill("nada");
  await button(page, "Processar").click();
  await expect(page.getByText("Texto não processado")).toBeVisible();
  await expect(button(page, "Tentar novamente")).toBeVisible();
  await button(page, "Descartar").click();
  await expect(page.getByText("Texto não processado")).toBeHidden();
});
