import { linkIn, newCnpj, newPerson, register, turn } from "../api.js";
import { button, either, enter, expect, test } from "../fixtures.js";

test("someone creates an account and a company, and starts", async ({
  page,
}) => {
  const person = newPerson("Joana Dona");
  await page.goto("/");
  await expect(page).toHaveURL(/login/);
  await page.getByRole("switch", { name: "Criar conta" }).click();
  await page.getByLabel("Nome completo").fill(person.name);
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha", { exact: true }).fill(person.password);
  await button(page, "Criar conta").click();

  await page.getByLabel("CNPJ", { exact: true }).fill("11.111.111/1111-11");
  await page.getByLabel("Nome da empresa", { exact: true }).fill("Socorro Dois Irmãos");
  await page.getByLabel("CNPJ", { exact: true }).fill(newCnpj());
  await button(page, "Cadastrar empresa").click();
  // It is the name of the company that shows from now on, not the one of the system
  await expect(page.getByText("Socorro Dois Irmãos").first()).toBeVisible();
  await expect(page.getByText(either("Primeiros passos", "Configuração inicial"))).toBeVisible();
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
