import { ask, logIn, newPerson } from "../api.js";
import { BACKOFFICE, findPerson, openBackoffice } from "../backoffice.js";
import { button, enter, expect, test } from "../fixtures.js";

/** What was in the page of the platform, and the accounts, now in the backoffice. */
const refused = (account: Parameters<typeof logIn>[0]) =>
  logIn(account).then(() => false, () => true);

test("finds someone by the email, the name or the number", async ({
  browser, office: _, owner,
}, info) => {
  const { id } = await ask<{ id: number }>("GET", "/me", undefined, await logIn(owner));
  const page = await openBackoffice(browser, info);
  const search = page.getByLabel("Buscar usuários");
  const found = page.getByRole("link", { name: new RegExp(owner.email) });
  for (const words of [owner.email.toUpperCase(), String(id)]) {
    await search.fill(words);
    await expect(found).toBeVisible();
  }
  await search.fill("joána dona");
  await expect(page.getByRole("link", { name: /Joana Dona/ }).first()).toBeVisible();
  await search.fill("ninguém com este nome");
  await expect(page.getByText("Nenhum usuário encontrado")).toBeVisible();
  // It is text, and not a way to ask for all of them
  await search.fill("%");
  await expect(page.getByText("Nenhum usuário encontrado")).toBeVisible();
  await page.context().close();
});

test("changes the email, and the user enters with the new one", async ({
  browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await findPerson(page, owner);
  await button(page, "Editar").click();
  const next = newPerson(owner.name);
  await page.getByLabel("E-mail", { exact: true }).fill(next.email);
  await button(page, "Salvar").click();
  await expect(page.getByText(new RegExp(`${next.email} · `))).toBeVisible();
  expect(await refused(owner)).toBe(true);
  expect(await refused(next)).toBe(false);
  // An email that is of someone else stays with them
  const other = newPerson("Outra Pessoa");
  await ask("POST", "/auth/register", { ...other });
  await button(page, "Editar").click();
  await page.getByLabel("E-mail", { exact: true }).fill(other.email);
  await button(page, "Salvar").click();
  await expect(page.getByText(/já usa este e-mail/)).toBeVisible();
  await page.context().close();
});

test("a suspended company closes for everyone in it, and comes back", async ({
  browser, office, owner,
}, info) => {
  const page = await openBackoffice(browser, info);
  await findPerson(page, owner);
  await page.getByRole("link", { name: /Guincho Boa Viagem/ }).click();
  await expect(page).toHaveURL(new RegExp(`/apps/gestao/companies/${office.id}`));
  await expect(page.getByRole("link", { name: /Joana Dona/ })).toBeVisible();
  await button(page, "Suspender").click();
  await button(page, "Suspender").last().click();
  await expect(page.getByText("Suspensa", { exact: true })).toBeVisible();
  await expect(logInAndSee(owner, office.id)).rejects.toThrow("COMPANY_SUSPENDED");
  await button(page, "Restabelecer").click();
  await expect(button(page, "Suspender")).toBeVisible();
  await logInAndSee(owner, office.id);
  await page.context().close();
});

async function logInAndSee(owner: Parameters<typeof logIn>[0], id: string) {
  return ask("GET", `/companies/${id}/services`, undefined, await logIn(owner));
}

test("the companies of the app, and what can be sent to the AI", async ({
  browser, office, isMobile,
}, info) => {
  const page = await openBackoffice(browser, info, "/apps/gestao/companies");
  await expect(page.getByText("Ativos em 30 dias")).toBeVisible();
  await page.getByLabel("Buscar por nome ou identificação fiscal").fill("Guincho Boa");
  await expect(page.getByRole("link", { name: /Guincho Boa Viagem/ }).first()).toBeVisible();
  await page.goto(`${BACKOFFICE}/apps/gestao/companies/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText(/não foi encontrad|não encontrad|indisponível/i).first()).toBeVisible();

  await page.goto(`${BACKOFFICE}/apps/gestao/credits`);
  const files = page.getByLabel("Tamanho máximo da foto (MB)");
  await files.fill("50");
  await expect(page.getByText(/Informe um valor de 0[.,]5 a 4/)).toBeVisible();
  const save = button(page, "Salvar limites de envio");
  await expect(save).toBeDisabled();
  if (!isMobile) {
    // The same for every test, so it goes back at once
    for (const size of ["3", "2"]) {
      await files.fill(size);
      await save.click();
      await expect(save).toBeDisabled();
      await expect(files).toHaveValue(size);
    }
  }
  await page.context().close();
});

test("nobody asks the servers of the backoffice from outside", async () => {
  const api = process.env.BACKOFFICE_API_URL ?? "http://localhost:5002";
  for (const origin of ["https://evil.test", "null", undefined]) {
    for (const [method, path] of [
      ["POST", "/people/search"],
      ["POST", "/people/gestao/1/visits"],
      ["PUT", "/people/gestao/1"],
      ["PUT", "/apps/gestao/logins/visits"],
      ["GET", "/apps/gestao/companies"],
    ]) {
      const answer = await fetch(api + path, {
        method,
        headers: { "Content-Type": "application/json", ...(origin && { Origin: origin }) },
        ...(method !== "GET" && { body: "{}" }),
      });
      expect([path, answer.status]).toEqual([path, 401]);
      // So a page of someone else can't read it, neither with the cookie
      expect(answer.headers.get("access-control-allow-origin")).toBeNull();
    }
  }
});
