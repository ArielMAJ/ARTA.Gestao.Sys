import type { Page } from "@playwright/test";
import { newPerson, register } from "../api.js";
import { button, expect, test } from "../fixtures.js";

const place = (name: string) => ({
  authorize_url: `https://accounts.example.com/${name}`,
  client_id: "gestao",
});

/** Here nobody logs in with Google or ARTA, so what the API says about them is pretend. */
async function pretend(page: Page, providers: string[], has_password: boolean) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
  };
  await page.route("**/auth/methods", (route) =>
    route.fulfill({
      headers,
      json: { password: true, google: place("google"), arta: place("arta") },
    })
  );
  await page.route("**/auth/arta", (route) =>
    route.fulfill({
      headers,
      json: { arta: providers.includes("arta"), providers, has_password },
    })
  );
  await page.route("**/auth/arta/disconnect", (route) => {
    if (route.request().method() === "POST") {
      const { provider } = route.request().postDataJSON();
      providers.splice(providers.indexOf(provider), 1);
    }
    return route.fulfill({ status: 204, headers });
  });
}

test("one of many logins is disconnected, and the last one stays", async ({
  page,
  office: _,
}) => {
  await pretend(page, ["google", "arta"], false);
  await page.goto("/account");
  await expect(page.getByText("Senha não definida")).toBeVisible();
  await expect(button(page, "Desconectar: Conta ARTA")).toBeEnabled();
  await expect(page.getByText(/única forma de acesso/)).toHaveCount(0);

  await button(page, "Desconectar: Conta Google").click();
  await button(page, "Desconectar Google").click();
  await expect(button(page, "Conectar: Conta Google")).toBeVisible();
  await expect(button(page, "Desconectar: Conta ARTA")).toBeDisabled();
  await expect(page.getByText(/única forma de acesso/)).toBeVisible();
});

test("with a password, every connected login can go", async ({
  page,
  office: _,
  owner,
}) => {
  await pretend(page, ["arta"], true);
  await page.goto("/account");
  await expect(page.getByText(owner.email).last()).toBeVisible();
  await expect(button(page, "Desconectar: Conta ARTA")).toBeEnabled();
  await expect(button(page, "Conectar: Conta Google")).toBeEnabled();
});

test("an email that has an account can't make another", async ({ page }) => {
  const person = newPerson();
  await register(person);
  await page.goto("/login");
  await page.getByRole("switch", { name: "Criar conta" }).click();
  await page.getByLabel("Nome completo").fill(person.name);
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha", { exact: true }).fill(person.password);
  await button(page, "Criar conta").click();
  await expect(
    page.getByText("Já existe uma conta com este e-mail.", { exact: true })
  ).toBeVisible();
});

/** Here everyone can create an account, so another answer of the API is pretend. */
async function registration(page: Page, who: string) {
  await page.route("**/auth/methods", (route) =>
    route.fulfill({
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
      },
      json: { password: true, registration: who },
    })
  );
  await page.goto("/login");
}

test("without new accounts, the page only has the login", async ({ page }) => {
  await registration(page, "nobody");
  await expect(
    page.getByText("Novos cadastros não estão disponíveis no momento.")
  ).toBeVisible();
  await expect(page.getByRole("switch", { name: "Criar conta" })).toHaveCount(0);
});

test("when it is full, the page says how to request an account", async ({
  page,
}) => {
  await registration(page, "full");
  await page.getByRole("switch", { name: "Criar conta" }).click();
  await expect(page.getByText(/limite de contas foi atingido/)).toBeVisible();
  await expect(page.getByText("Solicitar uma conta")).toBeVisible();
});

test("an email that isn't authorized is told so", async ({ page }) => {
  await page.route("**/auth/register", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 403,
          headers: { "Access-Control-Allow-Origin": "*" },
          json: { error: { code: "NOT_INVITED", message: "Not invited" } },
        })
      : route.fallback()
  );
  await registration(page, "list");
  await page.getByRole("switch", { name: "Criar conta" }).click();
  await expect(page.getByText(/restrito a e-mails autorizados/)).toBeVisible();
  const person = newPerson();
  await page.getByLabel("Nome completo").fill(person.name);
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha", { exact: true }).fill(person.password);
  await button(page, "Criar conta").click();
  await expect(
    page.getByText("Este e-mail não está autorizado para cadastro.")
  ).toBeVisible();
  await expect(page.getByText("Solicitar uma conta")).toBeVisible();
});
