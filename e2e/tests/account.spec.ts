import type { Page } from "@playwright/test";
import {
  type Account,
  emailWith,
  linkIn,
  newCompany,
  newPerson,
  register,
  turn,
  unreachablePerson,
} from "../api.js";
import { button, either, enter, expect, test } from "../fixtures.js";

const NOT_SENT = "Não foi possível enviar o e-mail. Tente novamente em instantes.";

async function createAccount(page: Page, person: Account) {
  await page.getByRole("switch", { name: "Criar conta" }).click();
  await page.getByLabel("Nome completo").fill(person.name);
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha", { exact: true }).fill(person.password);
  await button(page, "Criar conta").click();
}

test("someone creates an account and a company, and starts", async ({
  page,
}) => {
  const person = newPerson("Joana Dona");
  await page.goto("/");
  await expect(page).toHaveURL(/login/);
  await createAccount(page, person);

  await page.getByLabel("Nome da empresa", { exact: true }).fill("Socorro Dois Irmãos");
  await button(page, "Cadastrar empresa").click();
  // It is the name of the company that shows from now on, not the one of the system
  await expect(page.getByText("Socorro Dois Irmãos").first()).toBeVisible();
  await expect(page.getByText(either("Primeiros passos", "Configuração inicial"))).toBeVisible();
});

test("a personal space has its own words, and becomes a company", async ({
  page,
  isMobile,
}) => {
  const person = newPerson("Joana Dona");
  await page.goto("/");
  await createAccount(page, person);
  await page.getByRole("radio", { name: /^Para mim/ }).click();
  // Its name begins as the one of the person
  await expect(page.getByLabel("Nome do espaço", { exact: true })).toHaveValue("Joana Dona");
  await page.getByLabel(/^CPF, CNPJ/).fill("529.982.247-25");
  await button(page, "Criar espaço").click();
  await expect(page.getByText(either("Primeiros passos", "Configuração inicial"))).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByText(/^529\.982\.247-25/)).toBeVisible();
  if (!isMobile) await expect(page.getByRole("tab", { name: "Meu espaço" })).toBeVisible();

  await page.goto("/settings/company");
  await expect(button(page, "Excluir espaço")).toBeVisible();
  await page.getByRole("radio", { name: /^Para minha empresa/ }).click();
  await page.getByLabel("Nome da empresa", { exact: true }).fill("Joana Guinchos");
  await page.getByLabel(/^CPF, CNPJ/).fill("");
  await button(page, "Salvar").click();
  await expect(button(page, "Excluir empresa")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("radio", { name: /^Para minha empresa/ })).toBeChecked();
  await expect(page.getByLabel(/^CPF, CNPJ/)).toHaveValue("");
});

test("two companies can have the same name and tax ID", async ({ page }) => {
  for (const _ of [1, 2]) await newCompany(newPerson("Joana Dona"), "Guincho Igual");
  const person = newPerson("Joana Dona");
  await newCompany(person, "Guincho Igual");
  await enter(page, person);
  await page.goto("/new-company");
  await page.getByLabel("Nome da empresa", { exact: true }).fill("Guincho Igual");
  await page.getByLabel(/^CPF, CNPJ/).fill("11.222.333/0001-81");
  await button(page, /^Moeda/).click();
  await page.getByLabel("Pesquisar moeda").fill("ien");
  await page.getByText(/\(JPY\)/).click();
  await button(page, "Cadastrar empresa").click();
  await expect(page).not.toHaveURL(/new-company/);
  await page.goto("/settings/company");
  await expect(button(page, /^Moeda.*JPY/)).toBeVisible();
});

test("who takes care of the platform hears about a new account", async () => {
  const person = newPerson("Joana Dona");
  await register(person);
  const mail = await emailWith("owner@example.com", person.email);
  expect(mail.From.Name).toBe("ARTA SSO");
  expect(mail.Subject).toBe("New account in ARTA Gestão de Empresas");
  expect(mail.Text).toContain("Joana Dona");
});

test("a wrong password doesn't open an account", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("ninguem@example.com");
  await page.getByLabel("Senha", { exact: true }).fill("Not-the-password-1!");
  await button(page, "Entrar").click();
  await expect(page.getByText(either("E-mail ou senha errados.", "E-mail ou senha incorretos."))).toBeVisible();
});

test("a new login ends the one before, and says why", async ({
  page,
  office: _,
  owner,
  browser,
}) => {
  const other = await browser.newContext({ locale: "pt-BR" });
  const second = await other.newPage();
  await enter(second, owner);
  await page.goto("/expenses");
  await expect(page.getByText(/Você entrou em outro lugar|acessada em outro dispositivo/)).toBeVisible();
  await other.close();
});

test.describe("With emails", () => {
  // The rule has one list of people, so only one of these at a time
  test.describe.configure({ mode: "serial" });
  test.skip(({ isMobile }) => isMobile, "Nothing here changes with the size");
  test.afterAll(() => turn("emails", false));

  test("an account waits until its email is confirmed", async ({ page }) => {
    const person = newPerson();
    await turn("emails", true, [person.email]);
    await register(person);
    await enter(page, person);
    await expect(page.getByText("Confirme seu e-mail")).toBeVisible();
    await expect(page.getByLabel("Nome da empresa", { exact: true })).toBeHidden();

    await page.goto(await linkIn(person.email, "confirm-email"));
    await expect(page.getByText("E-mail confirmado")).toBeVisible();
    await button(page, "Continuar").click();
    await expect(page.getByLabel("Nome da empresa", { exact: true })).toBeVisible();
  });

  test("asking for the link again sends another", async ({ page }) => {
    const person = newPerson();
    await turn("emails", true, [person.email]);
    await page.clock.install();
    await page.goto("/login");
    await createAccount(page, person);
    await expect(
      page.getByText(`Um link de confirmação foi enviado para ${person.email}.`)
    ).toBeVisible();
    const first = await linkIn(person.email, "confirm-email");
    const resend = button(page, "Reenviar");
    await expect(resend).toBeDisabled();
    await expect(resend).toContainText(/(1:00|0:5\d)/);
    // A minute goes by
    await page.clock.fastForward(61_000);
    await button(page, "Reenviar").click();
    await expect(page.getByText("Novo link enviado.", { exact: false })).toBeVisible();
    await expect
      .poll(() => linkIn(person.email, "confirm-email"))
      .not.toBe(first);
    await expect(page.getByText(NOT_SENT)).toHaveCount(0);
  });

  test("an email that can't be sent is said, and not that it was", async ({
    page,
  }) => {
    const person = unreachablePerson();
    await turn("emails", true, [person.email]);
    await page.goto("/login");
    await createAccount(page, person);
    await expect(page.getByText("Confirme seu e-mail")).toBeVisible();
    await expect(page.getByText(NOT_SENT)).toBeVisible();
    const unsent = page.getByText(
      `Não foi possível enviar o link de confirmação para ${person.email}.`,
      { exact: false }
    );
    await expect(unsent).toBeVisible();

    // The account exists. Opening it again, nobody knows if there was an email
    await page.reload();
    await expect(page.getByText(/^Para continuar, confirme/)).toBeVisible();
    await expect(page.getByText(NOT_SENT)).toHaveCount(0);
    await button(page, "Reenviar").click();
    await expect(page.getByText(NOT_SENT)).toBeVisible();
    await expect(unsent).toBeVisible();
    await expect(page.getByText(/foi enviado para|Novo link enviado/)).toHaveCount(0);
    await expect(page.getByText(/Login temporariamente/)).toHaveCount(0);
  });

  test("asking for a new password while the emails are down", async ({
    page,
  }) => {
    const person = newPerson();
    await turn("emails", true, [person.email]);
    // Stopping the service would break the other tests
    await page.route("**/auth/password-reset", (route) =>
      route.fulfill({
        status: 503,
        headers: { "Access-Control-Allow-Origin": "*" },
        json: { error: { code: "EMAIL_NOT_SENT", message: "x" } },
      })
    );
    await page.goto("/forgot-password");
    await page.getByLabel("E-mail").filter({ visible: true }).fill(person.email);
    await button(page, "Enviar link").click();
    await expect(page.getByText(NOT_SENT)).toBeVisible();
    await expect(page.getByText("Verifique seu e-mail")).toHaveCount(0);
    await expect(button(page, "Enviar link")).toBeEnabled();
  });

  test("turning emails off lets everyone in", async ({ page }) => {
    const person = newPerson();
    await turn("emails", true, [person.email]);
    await register(person);
    await enter(page, person);
    await expect(page.getByText("Confirme seu e-mail")).toBeVisible();
    await turn("emails", false);
    await page.waitForTimeout(16_000);
    await page.reload();
    await expect(page.getByLabel("Nome da empresa", { exact: true })).toBeVisible();
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await page.goto("/login");
    await expect(button(page, "Entrar")).toBeVisible();
    await expect(page.getByText(either("Esqueci a senha", "Esqueci minha senha"))).toBeHidden();
  });

  test("someone who forgot the password chooses another", async ({ page }) => {
    const person = newPerson();
    await turn("emails", true, [person.email]);
    await register(person);
    await page.goto("/login");
    await page.getByText(either("Esqueci a senha", "Esqueci minha senha")).click();
    // The page before this one fades out
    await expect(page.getByLabel("Senha", { exact: true })).toBeHidden();
    await page.getByLabel("E-mail").filter({ visible: true }).fill(person.email);
    await button(page, "Enviar link").click();
    await expect(page.getByText(either("Olhe seu e-mail", "Verifique seu e-mail"))).toBeVisible();
    await page.goto(await linkIn(person.email, "reset-password"));
    const password = "Another-one-2!";
    await page.getByLabel("Nova senha").fill(password);
    await button(page, either("Trocar a senha", "Alterar senha")).click();
    await expect(page.getByText(/Senha trocada|Senha alterada/)).toBeVisible();
    await enter(page, { ...person, password });
  });
});
