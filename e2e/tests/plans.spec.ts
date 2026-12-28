import type { Page } from "@playwright/test";
import {
  asAdmin,
  ask,
  giveFeature,
  newCompany,
  newPerson,
  register,
  sell,
} from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

test.beforeAll(async () => {
  await sell();
  // As it is online: the plans are of a week
  const { rules } = await asAdmin<{ rules: object }>("GET", "credits");
  await asAdmin("PUT", "credits", { ...rules, allowance_period: "week" });
});

const link = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name, exact: true });

/** The login of the browser, as each account has only one */
const tokenOf = (page: Page) =>
  page.evaluate(() => localStorage.getItem("gestao.session")!);

/** The page of the pretend Stripe, which comes back by itself. */
async function pay(page: Page, amount: string, card = "") {
  await expect(page.getByText("Pretend payment").first()).toBeVisible();
  await expect(page.getByText(amount)).toBeVisible();
  await page.getByLabel("Card").fill(card);
  await button(page, "Pay").click();
}

/** The Equipe plan, in its trial, from the page of the plans. */
async function begin(page: Page) {
  await page.goto("/plans");
  await link(page, "Testar o Equipe").click();
  await expect(page.getByText("Primeira cobrança: R$ 149")).toBeVisible();
  await button(page, "Continuar para o pagamento").click();
  await pay(page, "7 days free, then R$ 149.00");
  await expect(page.getByText(/^Teste gratuito até/)).toBeVisible();
}

test("a limit shows the way to a plan, which opens it", async ({
  page,
  owner,
  office,
}) => {
  await giveFeature("plans", owner.email);
  // The free one has one payer, and there is one already
  await page.goto("/partners/new");
  await page.getByLabel("Nome", { exact: true }).fill("Seguros Sul");
  await button(page, "Salvar").click();
  await expect(page.getByText("Limite de pagadores atingido")).toBeVisible();
  await expect(page.getByText("O Grátis inclui 1 pagador.")).toBeVisible();
  await button(page, "Agora não").click();
  // What was written is still there
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue(
    "Seguros Sul"
  );
  await button(page, "Salvar").click();
  await button(page, "Ver planos").click();
  await expect(page).toHaveURL(/\/plans$/);

  await link(page, "Testar o Equipe").click();
  await page.getByLabel("Cupom de desconto").fill("nada");
  await button(page, "Aplicar").click();
  await expect(page.getByText("Cupom inválido para este plano.")).toBeVisible();
  await button(page, "Continuar para o pagamento").click();
  await pay(page, "7 days free, then R$ 149.00");

  // It waits for the payment to be known, without anyone opening it again
  await expect(page.getByText("Plano Equipe ativo.")).toBeVisible();
  await expect(page.getByText(/^Teste gratuito até/)).toBeVisible();
  await expect(page.getByRole("meter", { name: "Pagadores" })).toHaveAttribute(
    "aria-valuetext",
    "1 de 15"
  );
  await ask(
    "POST",
    `/companies/${office.id}/partners`,
    { name: "Seguros Sul" },
    await tokenOf(page)
  );
  await page.goto("/plan");
  await expect(page.getByRole("meter", { name: "Pagadores" })).toHaveAttribute(
    "aria-valuetext",
    "2 de 15"
  );
});

test("a trial is cancelled, kept and paid, and then has more credits", async ({
  page,
  owner,
  office,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await begin(page);
  await button(page, "Cancelar plano").click();
  await expect(page.getByText(/^Nada será cobrado/)).toBeVisible();
  await button(page, "Cancelar plano").last().click();
  await expect(page.getByText(/^Teste cancelado/)).toBeVisible();
  await button(page, "Manter o plano").click();
  await expect(page.getByText(/^Teste gratuito até/)).toBeVisible();

  await button(page, "Iniciar o plano agora").click();
  await button(page, "Pagar R$ 149").click();
  await expect(page.getByText(/^Próxima cobrança em/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("Equipe, mensal")).toBeVisible();

  // A larger one, which pays the difference now
  await page.goto("/plans");
  await link(page, "Mudar para o Empresa").click();
  await expect(page.getByText(/^A mudança é imediata/)).toBeVisible();
  await button(page, "Confirmar mudança").click();
  await expect(page.getByText("Limites do Empresa")).toBeVisible();

  await page.goto("/usage");
  await link(page, "Comprar: Créditos extras").click();
  await page.getByRole("radio", { name: /^Créditos de R\$ 20/ }).click();
  await button(page, "Pagar R$ 20").click();
  await pay(page, "R$ 20.00");
  await expect(page).toHaveURL(/\/usage/);
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("meter", { name: "Comprados" })).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
});

test("who comes by a link of another company tries it for longer", async ({
  page,
  owner,
  office,
  browser,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await page.goto("/referrals");
  const address = await page.getByText(/\/i\/[A-Z0-9-]+$/).textContent();
  const path = address!.slice(address!.indexOf("/i/"));

  const friend = newPerson("Bento Amigo");
  await register(friend);
  await giveFeature("plans", friend.email);
  const other = await (await browser.newContext()).newPage();
  // Before logging in, as who gets a link does
  await other.goto(path);
  await expect(other).toHaveURL(/login/);
  await enter(other, friend);
  await expect(other.getByText(/^Indicação registrada/)).toBeVisible();
  await other.getByLabel("Nome da empresa", { exact: true }).fill("Táxi do Bento");
  await other.getByRole("radio", { name: /^Táxi/ }).click();
  await button(other, "Cadastrar empresa").click();
  await expect(other.getByText("Táxi do Bento").first()).toBeVisible();
  await other.goto("/settings/forms");
  await expect(other.getByText("Táxi", { exact: true }).first()).toBeVisible();
  await other.goto("/plans");
  await link(other, "Testar o Essencial").click();
  await expect(other.getByText("Testar por 14 dias").first()).toBeVisible();
  await other.context().close();

  await page.reload();
  await expect(page.getByText("Em teste ou aguardando pagamento")).toBeVisible();
});

/** As Vercel says it online, from the address of the connection. */
const from = (page: Page, country: string) =>
  page.route(`${process.env.API_URL ?? "http://localhost:5001"}/**`, (route) =>
    route.continue({
      headers: { ...route.request().headers(), "x-vercel-ip-country": country },
    })
  );

test("who is in another country pays in dollars", async ({
  page,
  owner,
  office,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await from(page, "PT");
  await page.goto("/plans");
  await expect(page.getByText("US$ 49", { exact: true })).toBeVisible();
  await expect(page.getByText(/R\$ \d/)).toHaveCount(0);
  await link(page, "Testar o Equipe").click();
  await expect(page.getByText("Primeira cobrança: US$ 49")).toBeVisible();
  await button(page, "Continuar para o pagamento").click();
  await pay(page, "7 days free, then US$ 49.00");
  await expect(page.getByText(/^Teste gratuito até/)).toBeVisible();

  // It goes on in dollars, also when the person comes to Brazil
  await page.unrouteAll();
  await from(page, "BR");
  await page.goto("/plan");
  await button(page, "Iniciar o plano agora").click();
  await button(page, "Pagar US$ 49").click();
  await expect(page.getByText(/^Próxima cobrança em/)).toBeVisible();
  await page.goto("/plans");
  await expect(page.getByText("US$ 99", { exact: true })).toBeVisible();
  await page.goto("/credits");
  await page.getByRole("radio", { name: /^2\.000 créditos/ }).click();
  await button(page, "Pagar US$ 7").click();
  await expect(page.getByText("US$ 7.00")).toBeVisible();
});

test("a card has only one trial", async ({ page, owner, office, browser }) => {
  expect(office.id).toBeTruthy();
  const card = `card-${Date.now()}`;
  await giveFeature("plans", owner.email);
  await page.goto("/plans/essential");
  await button(page, "Continuar para o pagamento").click();
  await pay(page, "7 days free, then R$ 59.00", card);
  await expect(page.getByText(/^Teste gratuito até/)).toBeVisible();

  const second = newPerson("Bento Segundo");
  await newCompany(second, "Outra Conta");
  await giveFeature("plans", second.email);
  const other = await (await browser.newContext()).newPage();
  await enter(other, second);
  await other.goto("/plans/essential");
  await button(other, "Continuar para o pagamento").click();
  await pay(other, "7 days free, then R$ 59.00", card);
  await expect(other.getByText(/^Este cartão já teve um teste gratuito/)).toBeVisible();
  await expect(other.getByText("Limites do Grátis")).toBeVisible();
  // It can still have the plan, which is paid today
  await other.goto("/plans/essential");
  await button(other, "Continuar para o pagamento").click();
  await pay(other, "Total: R$ 59.00", card);
  await expect(other.getByText(/^Próxima cobrança em/)).toBeVisible();
  await expect(other.getByText(/^Este cartão já teve/)).toHaveCount(0);
  await other.context().close();
});

test("a new account in the same browser has no second trial", async ({
  page,
  owner,
  office,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await begin(page);
  const second = newPerson("Joana de Novo");
  await newCompany(second, "Outra Conta");
  await giveFeature("plans", second.email);
  // Only the login leaves, as when someone logs out
  await page.evaluate(() => localStorage.removeItem("gestao.session"));
  await enter(page, second);
  await page.goto("/plans/essential");
  await expect(page.getByText("Tudo liberado")).toBeVisible();
  await button(page, "Continuar para o pagamento").click();
  // Only now it is known, so nobody pays today without being told
  await expect(page.getByText(/^O teste gratuito já foi utilizado/)).toBeVisible();
  await expect(page.getByText("Cobrança de R$ 59")).toBeVisible();
  await button(page, "Continuar para o pagamento").click();
  await expect(page.getByText("Pretend payment").first()).toBeVisible();
  await expect(page.getByText("Total: R$ 59.00")).toBeVisible();
});

test("only administrators see the money, and nobody else finds the pages", async ({
  page,
  owner,
  office,
}) => {
  // Without the feature there are no plans
  await page.goto("/plans");
  await expect(page).toHaveURL(/\/settings/);
  await page.goto("/plan");
  await expect(page).toHaveURL(/\/settings/);
  await giveFeature("plans", owner.email);
  const [mine, other] = [
    await ask<{ code: string }>(
      "GET",
      `/companies/${office.id}/plan`,
      undefined,
      await tokenOf(page)
    ),
    await register(newPerson("Outra Pessoa")),
  ];
  expect(mine.code).toBeTruthy();
  await expect(
    ask("GET", `/companies/${office.id}/plan`, undefined, other)
  ).rejects.toThrow();
});

test("what was deleted has a page of its own, in every plan", async ({
  page,
  office,
}) => {
  const service = await ask<{ id: string }>(
    "POST",
    `/companies/${office.id}/services`,
    {
      form_id: office.forms.find(({ name }) => name === "Guincho")!.id,
      date: "2026-12-13",
      values: { exit_fee: 180, protocol: "A1" },
    },
    await tokenOf(page)
  );
  await ask(
    "DELETE",
    `/companies/${office.id}/services/${service.id}`,
    undefined,
    await tokenOf(page)
  );
  await page.goto("/deleted");
  await expect(page.getByText("Restam 30 dias")).toBeVisible();
  await button(page, /^Restaurar Guincho/).click();
  await expect(page.getByText("Registro restaurado.")).toBeVisible();
  await expect(page.getByText(/^Nenhum item excluído/)).toBeVisible();
  await page.goto(`/services/${service.id}`);
  await expect(page.getByText("R$ 180,00").first()).toBeVisible();
});
