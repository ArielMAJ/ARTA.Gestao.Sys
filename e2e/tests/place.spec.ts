import type { Page } from "@playwright/test";
import { button, choose, expect, star, test } from "../fixtures.js";

const box = "Digite sua mensagem";

/** Opens the conversation about what is in the page. Not in the versions before it */
async function openHere(page: Page) {
  await expect(star(page)).toBeVisible();
  await star(page).click();
  const here = page.getByText(/^Você está em: /);
  await expect(here.or(page.getByText(/^Olá, /)).first()).toBeVisible();
  test.skip(!(await here.count()), "This version doesn't know the page");
}

/** On a phone they are behind a button */
async function openChats(page: Page) {
  await page.goto("/assistant");
  await expect(page.getByLabel(box)).toBeVisible();
  const show = button(page, "Conversas");
  if (await show.isVisible()) await show.click();
}

test("in the settings, it says that it is for everyone, and changes what was asked", async ({
  page,
  office: _,
}) => {
  await page.goto("/settings/categories");
  await expect(page.getByText("Combustível").first()).toBeVisible();
  await openHere(page);
  await expect(page.getByText("Você está em: Configuração")).toBeVisible();
  await expect(page.getByText("vale para toda a empresa", { exact: false })).toBeVisible();
  // A suggestion that has to be completed isn't sent
  await button(page, "Adicionar a categoria…").click();
  await expect(page.getByLabel(box)).toHaveValue("Adicionar a categoria ");
  await page.getByLabel(box).pressSequentially("Fardas");
  await button(page, "Enviar").click();
  await expect(page.getByText("Pronto para revisão.")).toBeVisible();
  await button(page, "Salvar").last().click();
  await expect(button(page, /Remover.*Fardas|Fardas/).first()).toBeAttached();
  // The last one is of the notice that it was saved
  await button(page, "Fechar").first().click();
  await expect(page.getByLabel(box)).toBeHidden();

  // It is kept with where it began, and goes back there
  await openChats(page);
  await page
    .getByRole("link", { name: /Configuração · Categorias de despesa/ })
    // On a phone the page also has the recent ones, under the list
    .last()
    .click();
  await expect(page).toHaveURL(/chat=/);
  await page.getByRole("link", { name: /Esta conversa começou em/ }).click();
  await expect(page).toHaveURL(/settings\/categories$/);
});

test("a service is changed in its own page", async ({ page, office: _ }) => {
  await page.goto("/services/new");
  await choose(page, "Pagador", "Seguros Norte");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await expect(page.getByRole("radio", { checked: true })).toHaveText("A lançar");
  await openHere(page);
  await expect(page.getByText("Você está em: Serviço")).toBeVisible();
  await expect(page.getByText("Guincho · Seguros Norte").last()).toBeVisible();
  await button(page, "Marcar como pago").click();
  await expect(page.getByText("Pronto para revisão.")).toBeVisible();
  // Nothing changes before a yes
  await expect(page.getByRole("radio", { checked: true })).toHaveText("A lançar");
  await button(page, "Salvar").last().click();
  await expect(page.getByRole("radio", { checked: true })).toHaveText("Pago");
});

test("nothing is kept of what was only opened", async ({ page, office: _ }) => {
  await page.goto("/expenses");
  await openHere(page);
  await button(page, "Fechar").last().click();
  await openChats(page);
  await expect(page.getByText("Suas conversas aparecem aqui.")).toBeVisible();
});
