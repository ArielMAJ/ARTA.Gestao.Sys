import type { Page } from "@playwright/test";
import { ask } from "../api.js";
import { button, expect, test } from "../fixtures.js";

const URL = process.env.BACKOFFICE_URL ?? "http://localhost:5174";
const allowed = (page: Page) =>
  page.getByRole("switch", { name: "Permitir abrir como usuário" });

/** All of it: the backoffice, the accounts, the API of the app and the app in another tab. */
test("support opens the app as a user, and the company sees it", async ({
  page: theirs,
  browser,
  office,
  owner,
}, info) => {
  test.slow();
  const context = await browser.newContext();
  const page = await context.newPage();
  // A new login of a person ends the one before, so each worker is another one
  const who = ["Ada Admin", "Ana Admin"][info.parallelIndex];
  await page.goto(`${URL}/apps/gestao/logins`);
  await button(page, "Continuar com ARTA").click();
  await page.getByRole("link", { name: who }).click();
  await expect(allowed(page)).toBeVisible();
  if (!(await allowed(page).isChecked())) await allowed(page).click();
  await expect(allowed(page)).toBeChecked();

  await page.goto(`${URL}/people`);
  await page.getByLabel("Buscar usuários").fill(owner.email);
  await page.getByRole("link", { name: new RegExp(owner.email) }).click();
  const company = page.getByRole("link", { name: /Guincho Boa Viagem/ });
  await expect(company).toBeVisible();

  const open = async (reason: string, canChange = false) => {
    await button(page, "Abrir como Joana").click();
    if (canChange) await page.getByRole("radio", { name: "Ver e alterar" }).click();
    await expect(button(page, /^Abrir ARTA/)).toBeDisabled();
    await page.getByLabel("Motivo", { exact: true }).fill(reason);
    const opened = context.waitForEvent("page");
    await button(page, /^Abrir ARTA/).click();
    const tab = await opened;
    await expect(button(tab, "Encerrar")).toBeVisible();
    return tab;
  };
  const move = async (tab: Page, city: string) => {
    await tab.goto("/settings/company");
    await tab.getByLabel("Cidade").fill(city);
    await button(tab, "Salvar").click();
  };

  const looking = await open("Relatório em branco");
  await move(looking, "Recife");
  await expect(looking.getByText("somente para visualização")).toBeVisible();
  await button(looking, "Encerrar").click();
  await expect(looking.getByText("Acesso encerrado")).toBeVisible();

  const changing = await open("Ajuste da cidade", true);
  await move(changing, "Olinda");
  await expect(button(changing, "Salvar")).toBeHidden();
  // The way in, the money and the team are only of the user, also here
  const login = await changing.evaluate(() => sessionStorage.getItem("gestao.visit"));
  const closed = ask("DELETE", `/companies/${office.id}/team/1`, undefined, login!);
  await expect(closed).rejects.toThrow("ONLY_THE_USER");

  // The user is still logged in, and reads what was done
  await theirs.goto("/history");
  const support = theirs.getByText("Suporte ARTA, em nome de Joana Dona");
  await expect(support).toHaveCount(3);
  await expect(theirs.getByText("Recife")).toHaveCount(0);
  await theirs.goto("/settings/company");
  await expect(theirs.getByLabel("Cidade")).toHaveValue("Olinda");

  await page.reload();
  await expect(page.getByText(/“Relatório em branco”/)).toBeVisible();
  await expect(page.getByText(/“Ajuste da cidade”/)).toBeVisible();
  await company.click();
  await expect(page.getByRole("link", { name: /Joana Dona/ })).toBeVisible();
  await context.close();
});
