import type { Page } from "@playwright/test";
import { button, expect, star, test } from "../fixtures.js";

async function fillIn(page: Page) {
  await expect(button(page, "Salvar").last()).toBeVisible();
  // In a conversation. A sheet is over the star, and has a button
  const over = button(page, "Abrir o assistente");
  await ((await over.count()) ? over : star(page)).click();
  await expect(page.getByText("você revisa antes de salvar", { exact: false })).toBeVisible();
  await page.getByLabel("Digite sua mensagem").fill("o que foi combinado");
  await button(page, "Enviar").last().click();
  await expect(page.getByText("Formulário preenchido.", { exact: false }).first()).toBeVisible();
}

test("the AI fills in a service, keeps what was written, and the person saves it", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  const client = page.getByLabel("Cliente", { exact: true });
  await client.fill("Seu Zé");
  await fillIn(page);
  await expect(page.getByLabel("Protocolo", { exact: true })).toHaveValue("11225566");
  await expect(client).toHaveValue("Seu Zé");
  await expect(page).toHaveURL(/services\/new/);
  await button(page, "Salvar").last().click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await expect(page.getByText("Seu Zé").first()).toBeVisible();
});

test("an expense and a payer are filled in too", async ({ page, office: _ }) => {
  await page.goto("/expenses");
  await button(page, "Nova despesa").first().click();
  await fillIn(page);
  await expect(page.getByLabel("Fornecedor")).toHaveValue("Posto Exemplo");
  await button(page, "Salvar").last().click();
  await expect(page.getByText(/Posto Exemplo/)).toBeVisible();

  await page.goto("/partners/new");
  await fillIn(page);
  const name = page.getByLabel("Nome", { exact: true });
  await expect(name).toHaveValue("Seguradora Sul");
  await button(page, "Salvar").last().click();
  await expect(page).toHaveURL(/\/partners$/);
  await expect(page.getByText("Seguradora Sul")).toBeVisible();
});

test("what is typed right after saving is kept", async ({ page, office: _ }) => {
  await page.goto("/settings/company");
  const city = page.getByLabel("Cidade");
  // The answer with what was saved only comes after the next thing is written
  let answer = () => {};
  const isWritten = new Promise<void>((done) => (answer = done));
  await city.fill("Feira");
  await page.route("**/me", async (route) => {
    await isWritten;
    await route.fallback();
  });
  const asked = page.waitForRequest("**/me");
  await button(page, "Salvar").last().click();
  await asked;
  await city.fill("Serrinha");
  const answered = page.waitForResponse("**/me");
  answer();
  await answered;
  await page.waitForTimeout(500);
  await expect(city).toHaveValue("Serrinha");
});
