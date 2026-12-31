/**
 * How long a login lasts, which is chosen in the backoffice, and where an account is open.
 * It runs after the others (`alone`, in the settings), since it changes the whole app.
 */
import type { Browser, Page } from "@playwright/test";
import { ask, giveFeature, logIn, newPerson, turn } from "../api.js";
import { BACKOFFICE, openBackoffice } from "../backoffice.js";
import { button, enter, expect, test } from "../fixtures.js";

test.describe.configure({ mode: "serial" });

const save = async (page: Page) => {
  await button(page, "Salvar").click();
  await expect(page.getByText("Todas as alterações foram salvas")).toBeVisible();
};
const choose = (page: Page, field: string, unit: string) =>
  page.getByRole("radiogroup", { name: `${field}: unidade` }).getByRole("radio", { name: unit }).click();

const idle = (page: Page) => page.getByLabel("Sem usar o app", { exact: true });
const longest = (page: Page) => page.getByLabel("No máximo", { exact: true });

/** What every app begins with: 30 minutes, 8 hours, and only one */
async function goBackToUsual(page: Page) {
  await page.goto(`${BACKOFFICE}/apps/gestao/logins`);
  await expect(idle(page)).toBeVisible();
  await idle(page).fill("30");
  await choose(page, "Sem usar o app", "Minutos");
  await longest(page).fill("8");
  await choose(page, "No máximo", "Horas");
  await page.getByRole("radio", { name: "Só um", exact: true }).click();
  // When it was already like this, there is nothing to save
  if (await button(page, "Descartar").count()) await save(page);
}

/** The other places where the person logs in */
const onAnother = async (browser: Browser, person: Parameters<typeof enter>[1]) => {
  const page = await (
    await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
      viewport: { width: 1280, height: 800 },
      isMobile: false,
    })
  ).newPage();
  await enter(page, person);
  return page;
};

test("the backoffice chooses how long a login lasts, and in how many devices", async ({
  browser,
}, info) => {
  const page = await openBackoffice(browser, info, "/apps/gestao/logins");
  await expect(page.getByText("Duração do login", { exact: true })).toBeVisible();
  // A try that failed can have left it in another way
  await goBackToUsual(page);
  await page.reload();
  await expect(idle(page)).toHaveValue("30");
  await expect(longest(page)).toHaveValue("8");

  await choose(page, "Sem usar o app", "Dias");
  await expect(page.getByText("Precisa ser maior que o tempo sem uso.").first()).toBeVisible();
  await expect(button(page, "Salvar")).toBeDisabled();
  await longest(page).fill("90");
  await choose(page, "No máximo", "Dias");
  await expect(page.getByText(/^Quem já entrou continua com o máximo antigo/)).toBeVisible();
  await page.getByRole("radio", { name: "Vários", exact: true }).click();
  await expect(page.getByText(/^Ao salvar, todos os usuários deste aplicativo/)).toBeVisible();
  await save(page);

  await page.goto(`${BACKOFFICE}/apps/gestao/logins`);
  await expect(idle(page)).toHaveValue("30");
  await expect(longest(page)).toHaveValue("90");
  await expect(
    page
      .getByText(
        "Antes: 30 minutos sem uso, no máximo 8 horas, só um aparelho. Agora: 30 dias sem uso, no máximo 90 dias, vários aparelhos."
      )
      .first()
  ).toBeVisible();
  await page.context().close();
});

test("a person sees where the account is open, and leaves from there", async ({
  page,
  office: _,
  owner,
  browser,
}) => {
  await giveFeature("devices", owner.email);
  const others = [await onAnother(browser, owner), await onAnother(browser, owner), await onAnother(browser, owner)];
  // With many, the first one is still in
  await page.goto("/account");
  const entry = page.getByRole("link", { name: "Aparelhos conectados" });
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page.getByText("Este aparelho", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Em uso agora", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Chrome, Android")).toBeVisible();
  // And the one that made the company, which isn't a browser
  const leave = page.getByRole("button", { name: /^Sair de (Chrome, Windows|node)$/ });
  const before = 4;
  await expect(leave).toHaveCount(before);

  await leave.first().click();
  await expect(leave).toHaveCount(before - 1);
  await button(page, "Sair dos outros aparelhos").click();
  await expect(page.getByText("Sair dos outros 3 aparelhos?")).toBeVisible();
  await button(page, "Sair dos outros aparelhos").last().click();
  await expect(page.getByText("Sua conta não está aberta em nenhum outro lugar.")).toBeVisible();
  await expect(leave).toHaveCount(0);

  for (const other of others) {
    await other.goto("/expenses");
    await expect(other).toHaveURL(/login/);
    await other.context().close();
  }
  await page.reload();
  await expect(page.getByText("Este aparelho", { exact: true })).toBeVisible();
});

test("leaving all of them leaves this one too", async ({ page, office: _, owner, browser }) => {
  await giveFeature("devices", owner.email);
  const other = await onAnother(browser, owner);
  await page.goto("/devices");
  await button(page, "Sair de todos, inclusive este").click();
  await button(page, "Sair de todos, inclusive este").last().click();
  await expect(page).toHaveURL(/login/);
  await other.goto("/expenses");
  await expect(other).toHaveURL(/login/);
  await other.context().close();
});

test("without the feature nobody sees it, and the API refuses it", async ({ page, office: _, owner }) => {
  await page.goto("/account");
  await expect(button(page, "Sair")).toBeVisible();
  await expect(page.getByRole("link", { name: "Aparelhos conectados" })).toHaveCount(0);
  await page.goto("/devices");
  await expect(page).toHaveURL(/account/);
  await expect(ask("GET", "/auth/logins", undefined, await logIn(owner))).rejects.toThrow("FEATURE_OFF");
});

test("nobody ends the login of someone else", async ({ page, office: _, owner }) => {
  const stranger = newPerson("Ivo Estranho");
  await giveFeature("devices", owner.email);
  await giveFeature("devices", stranger.email);
  await ask("POST", "/auth/register", stranger);
  const [mine, theirs] = [await logIn(owner), await logIn(stranger)];
  const all = await ask<{ id: string }[]>("GET", "/auth/logins", undefined, mine);
  expect(all.length).toBeGreaterThan(1);
  for (const { id } of all) {
    await ask("DELETE", `/auth/logins/${id}`, undefined, theirs).catch(() => null);
  }
  await ask("POST", "/auth/logins/end", { this_too: true }, theirs);
  expect(await ask<object[]>("GET", "/auth/logins", undefined, mine)).toHaveLength(all.length);
  await page.reload();
  await expect(page).not.toHaveURL(/login/);
});

test("with only one, the next login ends the one before again", async ({ browser, owner }, info) => {
  const page = await openBackoffice(browser, info, "/apps/gestao/logins");
  await goBackToUsual(page);
  await page.context().close();
  await turn("devices", false);

  await ask("POST", "/auth/register", owner);
  const first = await logIn(owner);
  await logIn(owner);
  await expect(ask("GET", "/me", undefined, first)).rejects.toThrow(/REPLACED|NOT_LOGGED_IN/);
});
