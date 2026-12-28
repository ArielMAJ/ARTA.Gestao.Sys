import type { Page } from "@playwright/test";
import {
  type Account,
  ask,
  giveFeature,
  newCompany,
  newPerson,
  register,
  sell,
} from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

/** Each person has one space and one company for free. The others begin with a plan. */

test.beforeAll(sell);

const card = (page: Page, name: string | RegExp) =>
  page.getByRole("radio", { name });

/** The pretend Stripe, which comes back by itself. */
async function pay(page: Page, amount: string) {
  await expect(page.getByText("Pretend payment").first()).toBeVisible();
  await expect(page.getByText(amount)).toBeVisible();
  await button(page, "Pay").click();
}

async function openList(page: Page) {
  await button(page, /Trocar de empresa$/).first().click();
  await expect(page.getByText("Minhas empresas e espaços")).toBeVisible();
}

/** The second company, until its plans */
async function second(page: Page, name = "Reboque Norte") {
  // The server remembers for some seconds who has the plans
  await expect(async () => {
    await page.goto("/new-company");
    await expect(
      page.getByText(/^Esta empresa começa com um plano/)
    ).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(card(page, /^Para mim.*Grátis/)).toBeVisible();
  await expect(card(page, /^Para minha empresa.*Com plano/)).toBeVisible();
  await page.getByLabel("Nome da empresa", { exact: true }).fill(name);
  await button(page, "Escolher plano").click();
  await expect(page).toHaveURL(/\/plans$/);
  await expect(page.getByText(`Plano de ${name}`)).toBeVisible();
}

test("the second company begins with a plan, and opens after the payment", async ({
  page,
  owner,
  office,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await second(page);
  // The free one isn't for sale here
  await expect(card(page, /^Grátis/)).toHaveCount(0);
  await expect(card(page, /^Equipe/)).toBeChecked();
  await card(page, /^Essencial/).click();
  await expect(page.getByText(/^R\$\s59 hoje e todo mês/)).toBeVisible();
  await button(page, "Continuar para o pagamento").click();
  // There is no trial
  await pay(page, "R$ 59.00");
  await expect(page.getByText("Reboque Norte cadastrada")).toBeVisible();
  await expect(page.getByText(/^Plano Essencial ativo\./)).toBeVisible();
  await button(page, "Abrir empresa").click();
  await expect(page.getByText("Reboque Norte").first()).toBeVisible();
  await page.goto("/partners/new");
  await page.getByLabel("Nome", { exact: true }).fill("Seguros Sul");
  await button(page, "Salvar").click();
  await expect(page.getByText("Seguros Sul").first()).toBeVisible();
});

test("who leaves without paying can finish it or discard it", async ({
  page,
  owner,
  office,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await second(page);
  // Nothing else of it opens
  await page.goto("/services");
  await expect(page).toHaveURL(/\/plans$/);
  await button(page, "Voltar").click();
  await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();

  await openList(page);
  await expect(page.getByText("Pagamento não concluído")).toBeVisible();
  await button(page, "Concluir").click();
  await expect(page.getByText("Plano de Reboque Norte")).toBeVisible();
  await button(page, "Voltar").click();

  await openList(page);
  await button(page, "Descartar").click();
  await expect(page.getByText(/Nada foi cobrado\.$/)).toBeVisible();
  await button(page, "Descartar").last().click();
  await expect(page.getByText("Pagamento não concluído")).toHaveCount(0);
});

test("a space of their own is still free", async ({ page, owner, office }) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await page.goto("/new-company");
  await card(page, /^Para mim/).click();
  await expect(page.getByText(/começa com um plano/)).toHaveCount(0);
  await button(page, "Criar espaço").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(owner.name).first()).toBeVisible();
});

test("who was invited to a company begins theirs with a plan", async ({
  page,
}) => {
  const guest: Account = newPerson("Bia Convidada");
  const token = await register(guest);
  const office = await newCompany(newPerson("Joana Dona"));
  const { link } = await ask<{ link: string }>(
    "POST",
    `/companies/${office.id}/invitations`,
    { email: guest.email, role: "staff" },
    office.token
  );
  await ask(
    "POST",
    "/invitations/accept",
    { token: link.split("#token=")[1] },
    token
  );
  await giveFeature("plans", guest.email);
  await enter(page, guest);
  await second(page, "Reboque da Bia");
});

test("when the plan ends, what is there can still be seen", async ({
  page,
  owner,
  office,
}) => {
  expect(office.id).toBeTruthy();
  await giveFeature("plans", owner.email);
  await second(page);
  await button(page, "Continuar para o pagamento").click();
  await pay(page, "R$ 149.00");
  await button(page, "Abrir empresa").click();
  await expect(page.getByText("Reboque Norte").first()).toBeVisible();
  // As the server says it, once the period that was paid ends
  await page.route(/\/me$/, async (route) => {
    const answer = await route.fetch();
    const me = await answer.json();
    for (const one of me.companies) if (one.needs_plan) one.plan_state = "ended";
    await route.fulfill({ response: answer, json: me });
  });
  await page.goto("/");
  await expect(page.getByText("Plano encerrado")).toBeVisible();
  await button(page, "Baixar dados").click();
  const file = page.waitForEvent("download");
  await button(page, "Serviços").last().click();
  expect(await (await file).failure()).toBeNull();
  await button(page, "Fechar").last().click();
  await page.goto("/expenses");
  await button(page, "Nova despesa").first().click();
  await expect(page.getByText("Plano encerrado")).toBeVisible();
  await button(page, "Escolher plano").click();
  await expect(page.getByText("Plano de Reboque Norte")).toBeVisible();
});
