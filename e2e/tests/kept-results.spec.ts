import type { Page } from "@playwright/test";
import { button, expect, test } from "../fixtures.js";

/** What only a card that waits for an answer has */
const CHOICES = /^(Salvar|Confirmar|Descartar|Revisar|Ajustar com IA)$/;

async function writeService(page: Page) {
  await page.goto("/services/new");
  await page.getByLabel("Cliente", { exact: true }).fill("Antônio");
  await page.getByLabel("Veículo", { exact: true }).fill("Gol");
  await page.getByRole("switch", { name: "Valor fechado" }).click();
  await page.getByLabel("Valor acordado").pressSequentially("60000");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  return page.url();
}

async function ask(page: Page, text: string) {
  await page.goto("/assistant");
  await page.getByLabel("Digite sua mensagem").fill(text);
  await button(page, "Enviar").click();
  await expect(page).toHaveURL(/chat=/);
}

/** Opens the conversation again, when the server already knows how the card ended */
async function comeBack(page: Page, press: () => Promise<void>) {
  const kept = page.waitForResponse(/\/settled$/);
  await press();
  expect((await kept).status()).toBe(204);
  const address = page.url();
  await page.goto("/services");
  await page.goto(address);
}

const theState = (page: Page, name: string) => page.getByText(name, { exact: true });

test("what was found stays in the conversation", async ({ page, office: _ }) => {
  const service = await writeService(page);
  await ask(page, "encontre o guincho do Gol do Antônio");
  const found = page.getByRole("link", { name: /Guincho.*600,00/ });
  await expect(found).toBeVisible();
  await expect(theState(page, "1 resultado")).toBeVisible();
  await expect(button(page, "Fechar")).toHaveCount(0);
  await page.reload();
  await expect(found).toBeVisible();
  await found.click();
  await expect(page).toHaveURL(service);
  await page.goBack();
  await expect(found).toBeVisible();
});

test("what was saved stays, as saved", async ({ page, office: _ }) => {
  await ask(page, "Estou nas categorias. Cadastre Fardas");
  await expect(page.getByText("1 registro para revisão")).toBeVisible();
  // Corrected before it is saved
  await button(page, "Revisar").click();
  await page.getByLabel("Nome", { exact: true }).fill("Uniformes");
  await comeBack(page, () => button(page, "Salvar").click());
  await expect(theState(page, "Salvo")).toBeVisible();
  await expect(theState(page, "Uniformes")).toBeVisible();
  await expect(theState(page, "Fardas")).toHaveCount(0);
  await expect(button(page, CHOICES)).toHaveCount(0);
  await expect(page.getByText(/registros? (salvo|para revisão)/)).toHaveCount(0);
});

test("what was discarded stays, as discarded", async ({ page, office: _ }) => {
  const service = await writeService(page);
  await ask(page, "exclua esse serviço");
  await expect(theState(page, "Exclusão")).toBeVisible();
  await button(page, "Descartar").click();
  await expect(theState(page, "Descartado")).toBeVisible();
  await expect(theState(page, "Exclusão")).toBeVisible();
  // It said "0 registro salvo"
  await expect(page.getByText(/registros? (salvo|para revisão)/)).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(theState(page, "Descartado")).toBeVisible();
  await expect(button(page, CHOICES)).toHaveCount(0);
  await page.goto(service);
  await expect(button(page, "Editar")).toBeVisible();
});

test("what was deleted stays, as deleted", async ({ page, office: _ }) => {
  await writeService(page);
  await ask(page, "exclua esse serviço");
  await comeBack(page, () => button(page, "Confirmar").click());
  await expect(theState(page, "Excluído")).toBeVisible();
  await expect(button(page, CHOICES)).toHaveCount(0);
});

test("a changed service keeps what changed, and opens", async ({ page, office: _ }) => {
  const service = await writeService(page);
  await ask(page, "marca o serviço como pago");
  await expect(page.getByText(/A lançar → Pago/)).toBeVisible();
  await comeBack(page, () => button(page, "Salvar").click());
  await expect(theState(page, "Salvo")).toBeVisible();
  await expect(page.getByText(/A lançar → Pago/)).toBeVisible();
  await page.getByRole("link", { name: /Alteração de serviço/ }).click();
  await expect(page).toHaveURL(service);
});

test("what was corrected in its own page is what stays", async ({ page, office: _ }) => {
  await ask(page, "Estou na página de cadastrar um pagador. Cadastre a Seguradora Sul");
  await button(page, "Revisar").click();
  await expect(page).toHaveURL(/partners\/new/);
  await page.getByLabel("Nome", { exact: true }).fill("Seguradora Sul S.A.");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/assistant/);
  await expect(theState(page, "Seguradora Sul S.A.")).toBeVisible();
  await expect(theState(page, "Salvo")).toBeVisible();
});
