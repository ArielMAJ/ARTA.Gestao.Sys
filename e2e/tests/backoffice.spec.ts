import type { Page } from "@playwright/test";
import { button, expect, test } from "../fixtures.js";

const URL = process.env.BACKOFFICE_URL ?? "http://localhost:5174";

/** The texts of the live version and of the next one, until the next is live */
const either = (page: Page, ...names: string[]) =>
  page.getByRole("button", { name: new RegExp(`^(${names.join("|")})$`) });

async function logIn(page: Page, who: string, path = "/") {
  await page.goto(URL + path);
  await either(page, "Continuar com ARTA", "Continuar com a ARTA").click();
  await page.getByRole("link", { name: who }).click();
}

test("a feature is created and deleted, from the page to the database", async ({
  page,
}, info) => {
  // A new login of a person ends the one before, so each worker is another one
  const who = ["Ada Admin", "Ana Admin"][info.parallelIndex];
  await logIn(page, who, "/apps/gestao/features");
  const name = `e2e-${Math.random().toString(36).slice(2, 10)}`;
  const feature = either(page, `Editar ${name}`, `Mudar ${name}`);
  const configure = async () => {
    await page.getByRole("textbox", { name: /^(Adicionar recurso|Outra função)$/ }).fill(name);
    await button(page, "Configurar").click();
    await expect(button(page, "Salvar")).toBeVisible();
  };

  await configure();
  await expect(button(page, "Excluir")).toHaveCount(0);
  await page.getByRole("switch", { name: /^(Ativo|Ligado)$/ }).click();
  await button(page, "Salvar").click();
  await expect(feature).toContainText(/(Ativo|Ligado) para todos/);
  await page.reload();
  await feature.click();
  await expect(page.getByText(new RegExp(`(Ativo|Ligado) para todos, por ${who}`))).toBeVisible();

  await button(page, "Excluir").click();
  await either(page, "Cancelar", "Voltar").last().click();
  await expect(either(page, "Excluir recurso", "Excluir função")).toHaveCount(0);
  await button(page, "Excluir").click();
  await either(page, "Excluir recurso", "Excluir função").click();
  await expect(button(page, "Salvar")).toHaveCount(0);
  await expect(feature).toHaveCount(0);

  // The database forgot it, and not only this page. The others are still there
  await page.reload();
  await expect(either(page, "Editar mcp", "Mudar mcp")).toBeVisible();
  await expect(feature).toHaveCount(0);
  await configure();
  await expect(button(page, "Excluir")).toHaveCount(0);
});

test("who isn't in the list doesn't enter the backoffice", async ({ page }) => {
  await logIn(page, "Bia Visitante");
  await expect(page.getByText("bia", { exact: true })).toBeVisible();
  await page.goto(`${URL}/apps/gestao/features`);
  await expect(either(page, "Continuar com ARTA", "Continuar com a ARTA")).toBeVisible();
});
