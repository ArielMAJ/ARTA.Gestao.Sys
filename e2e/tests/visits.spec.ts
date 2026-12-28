import type { Page } from "@playwright/test";
import { API_URL, ask, logIn, newCompany, newPerson, register } from "../api.js";
import { allowVisits, findPerson, loginOf, openAs, openBackoffice } from "../backoffice.js";
import { button, enter, expect, test } from "../fixtures.js";

/** Support opens the app as a user: the backoffice, the logins, the API and the app. */
test.describe.configure({ mode: "serial" });

const over = (tab: Page) => tab.getByText("Acesso encerrado");
const cityOf = (page: Page) => page.getByLabel("Cidade");
async function move(tab: Page, city: string) {
  await tab.goto("/settings/company");
  await cityOf(tab).fill(city);
  await button(tab, "Salvar").click();
}
/** What the server answers to who doesn't use the app */
const statusOf = async (method: string, path: string, token: string, body = {}) => {
  const answer = await fetch(API_URL + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    ...(method !== "GET" && { body: JSON.stringify(body) }),
  });
  return `${answer.status} ${(await answer.json().catch(() => null))?.error?.code ?? ""}`.trim();
};

test("only looks, and nothing that is pressed changes anything", async ({
  page: theirs, browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  await expect(page.getByRole("link", { name: /Guincho Boa Viagem/ })).toBeVisible();
  const tab = await openAs(page, "Relatório em branco");
  await expect(tab.getByText(/Somente visualização|somente ver/)).toBeVisible();
  await expect(tab.getByText("Guincho Boa Viagem").first()).toBeVisible();
  // The code left the address
  expect(tab.url()).not.toContain("code");

  await move(tab, "Recife");
  await expect(tab.getByText("somente para visualização")).toBeVisible();
  // It goes on after the page loads again
  await tab.reload();
  await expect(button(tab, "Encerrar")).toBeVisible();
  await expect(cityOf(tab)).toHaveValue("");

  // The user is still logged in
  await theirs.goto("/settings/company");
  await expect(cityOf(theirs)).toHaveValue("");

  await button(tab, "Encerrar").click();
  await expect(over(tab)).toBeVisible();
  await tab.goto("/services");
  await expect(over(tab)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/“Relatório em branco”/)).toBeVisible();
  await page.context().close();
});

test("changes the work of the company, which sees that it was support", async ({
  page: theirs, browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  const tab = await openAs(page, "Ajuste da cidade", true);
  await move(tab, "Olinda");
  await expect(button(tab, "Salvar")).toBeHidden();
  await theirs.goto("/settings/company");
  await expect(cityOf(theirs)).toHaveValue("Olinda");
  await theirs.goto("/history");
  // When it was opened, and the change
  await expect(theirs.getByText("Suporte ARTA, em nome de Joana Dona")).toHaveCount(2);
  await expect(theirs.getByText("Com permissão para alterar")).toBeVisible();
  await page.context().close();
});

test("the server refuses what is only of the user, also by hand", async ({
  browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  const one = `/companies/${office.id}`;
  const work = [
    ["PUT", one],
    ["POST", `${one}/services`],
    ["POST", `${one}/expenses`],
    ["PUT", `${one}/settings`],
  ];
  const theirs = [
    ["POST", "/companies"],
    ["POST", `${one}/delete`],
    ["POST", `${one}/invitations`],
    ["DELETE", `${one}/team/1`],
    ["POST", `${one}/connections`],
    ["POST", `${one}/plan/checkout`],
    ["POST", `${one}/plan/cancel`],
    ["PUT", `${one}/credits/spending`],
    ["POST", "/auth/arta/disconnect"],
    ["POST", "/auth/email-confirmation"],
  ];
  const seeing = await loginOf(await openAs(page, "Somente olhar"));
  for (const [method, path] of work) {
    expect([path, await statusOf(method, path, seeing)]).toEqual([path, "403 VISIT_ONLY_LOOKS"]);
  }
  const changing = await loginOf(await openAs(page, "Alterar algo", true));
  for (const [method, path] of theirs) {
    for (const login of [seeing, changing]) {
      expect([path, await statusOf(method, path, login)]).toEqual([path, "403 ONLY_THE_USER"]);
    }
  }
  // Neither the platform, nor the assistants
  expect(await statusOf("GET", "/admin/companies", changing)).toBe("404 NOT_FOUND");
  expect(await statusOf("POST", "/mcp", changing)).toMatch(/^401/);
  await page.context().close();
});

test("sees neither more than the user, nor the company of another", async ({
  browser, office, owner,
}, info) => {
  const stranger = await newCompany(newPerson("Outra Pessoa"), "Reboque Alheio");
  const invited = newPerson("Keila Ajuda");
  const { link } = await ask<{ link: string }>(
    "POST",
    `/companies/${office.id}/invitations`,
    { email: invited.email, role: "staff" },
    await logIn(owner)
  );
  const token = link.split("#token=")[1];
  await ask("POST", "/invitations/accept", { token }, await register(invited));
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, invited);
  const tab = await openAs(page, "O que ela vê", true);
  await tab.goto("/history");
  // Who has restricted access doesn't have a history
  await expect(tab).not.toHaveURL(/history/);
  const login = await loginOf(tab);
  expect(await statusOf("GET", `/companies/${office.id}/history`, login)).toMatch(/^40[34]/);
  expect(await statusOf("GET", `/companies/${stranger.id}/services`, login)).toBe("404 NOT_FOUND");
  await page.context().close();
});

test("the code opens only once", async ({ browser, office, owner }, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  let door = "";
  page.context().on("page", (tab) =>
    tab.on("framenavigated", (frame) => {
      if (frame.url().includes("#code=")) door = frame.url();
    })
  );
  await openAs(page, "Código usado");
  expect(door).toContain("/visit#code=");
  const other = await (await browser.newContext()).newPage();
  await other.goto(door);
  await expect(other.getByText("Link inválido ou expirado.")).toBeVisible();
  await other.goto("/visit#code=" + "x".repeat(43));
  await other.reload();
  await expect(other.getByText("Link inválido ou expirado.")).toBeVisible();
  await other.context().close();
  await page.context().close();
});

test("the login of who supports isn't touched in the same browser", async ({
  browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  const me = newPerson("Ariel Suporte");
  await newCompany(me, "Empresa do Suporte");
  const mine = await page.context().newPage();
  await enter(mine, me);
  await findPerson(page, owner);
  const tab = await openAs(page, "Mesmo navegador");
  await expect(tab.getByText("Guincho Boa Viagem").first()).toBeVisible();
  await mine.reload();
  await expect(mine.getByText("Empresa do Suporte").first()).toBeVisible();
  await expect(button(mine, "Encerrar")).toHaveCount(0);
  await button(tab, "Encerrar").click();
  await expect(over(tab)).toBeVisible();
  // It doesn't fall into the other login
  await tab.goto("/");
  await expect(over(tab)).toBeVisible();
  await mine.reload();
  await expect(mine.getByText("Empresa do Suporte").first()).toBeVisible();
  await page.context().close();
});

test("asks for a reason, and gives it up without a trace", async ({
  browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  await button(page, "Abrir como Joana").click();
  const open = button(page, /^Abrir ARTA/);
  await expect(open).toBeDisabled();
  for (const reason of ["ab", "    "]) {
    await page.getByLabel("Motivo", { exact: true }).fill(reason);
    await expect(open).toBeDisabled();
  }
  await page.getByLabel("Motivo", { exact: true }).fill("abc");
  await expect(open).toBeEnabled();
  await button(page, "Cancelar").click();
  await expect(open).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Nenhum acesso registrado.")).toBeVisible();
  await page.context().close();
});

test("who is blocked leaves at once, with the visits, until being unblocked", async ({
  page: theirs, browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  const tab = await openAs(page, "Antes do bloqueio");
  const login = await loginOf(tab);
  await button(page, "Bloquear").click();
  await button(page, "Bloquear").last().click();
  await expect(page.getByText("Bloqueado", { exact: true })).toBeVisible();
  await expect(button(page, "Abrir como Joana")).toHaveCount(0);
  await expect(ask("GET", "/me", undefined, login)).rejects.toThrow("NOT_LOGGED_IN");
  await theirs.goto("/services");
  await expect(theirs).toHaveURL(/login/);
  await expect(logIn(owner)).rejects.toThrow();

  await button(page, "Desbloquear").click();
  await expect(button(page, "Bloquear")).toBeVisible();
  await enter(theirs, owner);
  await expect(ask("GET", "/me", undefined, login)).rejects.toThrow("NOT_LOGGED_IN");
  await page.context().close();
});

test("ends with the switch, and doesn't come back with it", async ({
  browser, office, owner, isMobile,
}, info) => {
  test.skip(isMobile, "The switch is the same for every test");
  const page = await openBackoffice(browser, info);
  await allowVisits(page);
  await findPerson(page, owner);
  const tab = await openAs(page, "Interruptor");
  const login = await loginOf(tab);
  expect(await statusOf("GET", "/me", login)).toBe("200");
  const settings = await page.context().newPage();
  await allowVisits(settings, false);
  expect(await statusOf("GET", "/me", login)).toMatch(/^401/);
  await tab.goto("/services");
  await expect(over(tab)).toBeVisible();
  await page.reload();
  await expect(button(page, "Editar")).toBeVisible();
  await expect(button(page, "Abrir como Joana")).toHaveCount(0);
  await allowVisits(settings);
  expect(await statusOf("GET", "/me", login)).toMatch(/^401/);
  await page.context().close();
});
