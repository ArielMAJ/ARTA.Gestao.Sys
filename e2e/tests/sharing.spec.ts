import type { Page } from "@playwright/test";
import { button, choose, expect, test } from "../fixtures.js";

/** What goes to WhatsApp or to an email, without opening the window of the device. */
async function shared(page: Page): Promise<string> {
  await page.evaluate(() => {
    navigator.share = async ({ text, url } = {}) => {
      (window as never as { sent: string }).sent = `${text} ${url}`;
    };
  });
  await button(page, "Compartilhar").last().click();
  return page.evaluate(() => (window as never as { sent: string }).sent);
}

test("a service says what it is, and is shared with a sentence", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  await page.getByLabel("Cliente", { exact: true }).fill("Seu Zé");
  await page.getByRole("switch", { name: "Valor fechado" }).click();
  await page.getByLabel("Valor acordado").pressSequentially("60000");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await expect(page.getByText("Serviço", { exact: true })).toBeVisible();
  expect(await shared(page)).toBe(
    `Veja este serviço da Guincho Boa Viagem: ${page.url()}`
  );
});

test("an expense has a link that opens it", async ({ page, office: _ }) => {
  await page.goto("/expenses");
  await button(page, "Nova despesa").click();
  await page.getByLabel("Valor", { exact: true }).fill("850,00");
  await choose(page, "Categoria", "Combustível");
  await page.getByLabel("Fornecedor").fill("Posto Central");
  await button(page, "Salvar").click();
  // The sheet also says the category while it closes
  await expect(page.getByLabel("Fornecedor")).toHaveCount(0);
  await page.getByText("Combustível").first().click();
  const [, link] = (await shared(page)).match(
    /^Veja esta despesa da Guincho Boa Viagem: (http\S+)$/
  )!;

  // The same sheet, over the others
  await page.goto(link);
  await expect(page.getByText("Despesa", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Fornecedor")).toHaveValue("Posto Central");
  await page.getByLabel("Fornecedor").fill("Posto Norte");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText(/Posto Norte/)).toBeVisible();
});

test("the first page is only of the figures", async ({ page, office: _ }) => {
  await page.goto("/");
  await expect(page.getByTestId("balance")).toBeVisible();
  await expect(button(page, "Novo serviço")).toHaveCount(0);
  await expect(button(page, "Nova despesa")).toHaveCount(0);
});
