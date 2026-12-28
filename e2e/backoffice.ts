/** What the tests do in the backoffice, as someone who takes care of the platform. */
import type { Browser, Page, TestInfo } from "@playwright/test";
import type { Account } from "./api.js";
import { button, expect } from "./fixtures.js";

export const BACKOFFICE = process.env.BACKOFFICE_URL ?? "http://localhost:5174";

/** Another browser, already in the backoffice */
export async function openBackoffice(
  browser: Browser,
  info: TestInfo,
  path = "/people"
): Promise<Page> {
  const page = await (await browser.newContext(info.project.use)).newPage();
  // A new login of a person ends the one before, so each worker is another one
  const who = ["Ada Admin", "Ana Admin"][info.parallelIndex];
  await page.goto(BACKOFFICE + path);
  await button(page, "Continuar com ARTA").click();
  await page.getByRole("link", { name: who }).click();
  await expect(button(page, "Continuar com ARTA")).toHaveCount(0);
  return page;
}

export const allowed = (page: Page) =>
  page.getByRole("switch", { name: "Permitir abrir como usuário" });

/** If the app can be opened as someone. It is the same for every test */
export async function allowVisits(page: Page, isOn = true) {
  await page.goto(`${BACKOFFICE}/apps/gestao/logins`);
  await expect(allowed(page)).toBeVisible();
  if ((await allowed(page).isChecked()) !== isOn) await allowed(page).click();
  await expect(allowed(page)).toBeChecked({ checked: isOn });
}

export async function findPerson(page: Page, { email }: Pick<Account, "email">) {
  await page.goto(`${BACKOFFICE}/people`);
  await page.getByLabel("Buscar usuários").fill(email);
  await page.getByRole("link", { name: new RegExp(email.replace(".", "\\.")) }).click();
  await expect(button(page, "Editar")).toBeVisible();
}

/** The app in another tab, as the person whose page is open */
export async function openAs(
  page: Page,
  reason: string,
  canChange = false
): Promise<Page> {
  await button(page, /^Abrir como/).click();
  if (canChange) await page.getByRole("radio", { name: "Ver e alterar" }).click();
  await page.getByLabel("Motivo", { exact: true }).fill(reason);
  const opened = page.context().waitForEvent("page");
  await button(page, /^Abrir ARTA/).click();
  const tab = await opened;
  await expect(button(tab, "Encerrar")).toBeVisible();
  return tab;
}

/** The login of a visit, for who writes the requests by hand */
export const loginOf = (tab: Page): Promise<string> =>
  tab.evaluate(() => sessionStorage.getItem("gestao.visit") ?? "");
