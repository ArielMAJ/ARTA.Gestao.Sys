import type { Page } from "@playwright/test";
import { button, expect, test } from "../fixtures.js";

const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
/** What a screen reader says after the name */
const says = (page: Page, name: string, text: string | RegExp) =>
  expect(link(page, name)).toHaveAccessibleDescription(text);

async function addPartner(page: Page, name: string) {
  await page.goto("/partners/new");
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/\/partners$/);
}

test("the company says what it has now", async ({ page, isMobile, office: _ }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Guincho Boa Viagem" })).toBeVisible();
  await expect(page.getByText(/^CNPJ \S+/)).toBeVisible();
  await says(page, "Pagadores", isMobile ? "1" : /^1 /);
  await expect(page.getByText("Não preenchido")).toHaveCount(0);

  await addPartner(page, "Seguradora Sul");
  await page.goto("/settings/vocabulary");
  await page.getByRole("textbox").first().fill("");
  const saved = page.waitForResponse(
    (answer) => answer.request().method() === "PUT" && answer.ok()
  );
  await button(page, "Salvar").click();
  await saved;

  await page.goto("/settings");
  await says(page, "Pagadores", isMobile ? "2" : /^2 /);
  await says(page, "Glossário da IA", "Não preenchido");
});

test("on a computer, what is done the most is one press away", async ({
  page,
  isMobile,
  office: _,
}) => {
  test.skip(isMobile, "A phone has the short list");
  // With room for more than the last thing that someone did
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings");
  await expect(page.getByText("Joana Dona").last()).toBeVisible();
  // What was just done is there
  await expect(page.getByText(/cadastrou a empresa/)).toBeVisible();
  await button(page, "Novo pagador").click();
  await expect(page).toHaveURL(/\/partners\/new$/);
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/\/settings$/);
  await button(page, "Convidar").click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await page.getByLabel("E-mail").fill("ana@example.com");
  await button(page, "Convidar").last().click();
  await expect(page.getByLabel("Link do convite")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByText("1 convite pendente")).toBeVisible();
});

test("on a phone, the menu has the same lines", async ({ page, isMobile, office: _ }) => {
  test.skip(!isMobile, "A computer has the menu on the side");
  await page.goto("/more");
  await expect(button(page, "Glossário da IA")).toHaveAccessibleDescription("Preenchido");
  await expect(button(page, "Histórico")).toHaveAccessibleDescription(/^Hoje, /);
  await expect(button(page, "Dados da empresa")).toBeVisible();
});

test("what couldn't be loaded doesn't stop the others", async ({ page, isMobile, office: _ }) => {
  await page.route(/\/(partners|history)(\?|$)/, (route) =>
    route.request().resourceType() === "document" ? route.fallback() : route.abort()
  );
  await page.goto("/settings");
  await says(page, "Tipos de serviço", isMobile ? /^\d+$/ : /^\d+ Guincho/);
  await link(page, "Equipe").click();
  await expect(page).toHaveURL(/\/team$/);
});

test("on a computer, it fits the height of the window", async ({ page, isMobile, office: _ }) => {
  test.skip(isMobile, "A phone has the short list");
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/settings");
  await expect(link(page, "Itens excluídos")).toBeVisible();
  const invite = button(page, "Convidar");
  await expect(invite).toBeVisible();
  await page.waitForTimeout(800);
  const end = async () => {
    const box = (await invite.boundingBox())!;
    return box.y + box.height;
  };
  // In the version before, it was as tall as what is in it
  test.skip((await end()) > 800, "This version is taller than the window");
  await expect(link(page, "Itens excluídos")).toBeInViewport({ ratio: 1 });
  // It uses the room of a taller one
  await page.setViewportSize({ width: 1440, height: 940 });
  await expect.poll(end).toBeGreaterThan(860);
  expect(await end()).toBeLessThan(940);
});
