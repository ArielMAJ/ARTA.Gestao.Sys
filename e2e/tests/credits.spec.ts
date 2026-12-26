import {
  ADMINS,
  ask,
  logIn,
  newCnpj,
  newCompany,
  newPerson,
} from "../api.js";
import { button, either, enter, expect, test } from "../fixtures.js";

test("the AI uses the credits of the company, and says when they are over", async ({
  page,
  owner,
  office: _,
}) => {
  await page.goto("/capture");
  await expect(button(page, "30 créditos")).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await button(page, either("Escolher fotos", "Selecionar fotos")).click();
  await (await chooser).setFiles("notebook.png");
  await button(page, either("Ler e preencher", "Processar")).click();
  await expect(page.getByText(/3 (para conferir|registros? para revisão)/)).toBeVisible();
  await expect(button(page, "28 créditos")).toBeVisible();

  // Where they went
  await button(page, "28 créditos").click();
  await expect(page.getByText(either("Primeiros créditos", "Créditos iniciais"))).toBeVisible();
  await expect(page.getByText("+30")).toBeVisible();
  await expect(page.getByText("-2", { exact: true })).toBeVisible();
  await button(page, "Fechar").last().click();

  // Nobody gets more by creating another company
  const token = await logIn(owner);
  const { id } = await ask<{ id: string }>(
    "POST",
    "/companies",
    { cnpj: newCnpj(), name: "Outra", template: "towing" },
    token
  );
  const other = await ask<{ credits: number }>(
    "GET",
    `/companies/${id}/credits`,
    undefined,
    token
  );
  expect(other.credits).toBe(0);
});

test("without credits nothing is read, and everything else works", async ({
  page,
  isMobile,
  office: { id },
}) => {
  test.skip(isMobile, "The admin has one login at a time");
  const admin = await logIn(ADMINS.credits);
  await ask("POST", `/admin/companies/${id}/credits`, { amount: -30 }, admin);
  await page.goto("/capture");
  await expect(button(page, "Sem créditos")).toBeVisible();
  await expect(page.getByText(/Não há créditos para isso agora|Créditos insuficientes/)).toBeVisible();
  await expect(button(page, "Apoiar no GitHub")).toBeVisible();
  await expect(button(page, either("Pedir mais", "Solicitar créditos"))).toBeVisible();
  await page.getByPlaceholder(/Escreva|Texto/).fill("guincho 340 km, 1.250,00");
  await button(page, either("Ler e preencher", "Processar")).click();
  await expect(
    page
      .getByText(/A empresa não tem créditos para isso agora|Créditos insuficientes/)
      .first()
  ).toBeVisible();
  await button(page, "Novo serviço").click();
  await expect(page).toHaveURL(/services\/new/);
});

test("the admin of the platform gives credits and chooses the limits", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The admin has one login at a time");
  const name = `Reboque ${Date.now()}`;
  await newCompany(newPerson("Joana Dona"), name);
  await enter(page, ADMINS.page);
  await page.goto("/platform");
  await expect(page.getByText(either("Quantos créditos custa cada uso", "Créditos por uso"))).toBeVisible();
  await page.getByPlaceholder(either("Procurar por nome ou CNPJ", "Pesquisar por nome ou CNPJ")).fill(name);
  await expect(button(page, either("Ver", "Consultar"))).toHaveCount(1);
  await expect(page.getByText(/30 créditos$/)).toBeVisible();
  await button(page, `Limites de ${name}`).click();
  await expect(page.getByText(/30 créditos e 0 (grátis|gratuitos)/)).toBeVisible();
  await button(page, either("Dar", "Adicionar")).click();
  await expect(page.getByText(/80 créditos e 0 (grátis|gratuitos)/)).toBeVisible();
  await expect(page.getByText(either("Mudança da plataforma", "Ajuste da plataforma"))).toBeVisible();

  await page.getByLabel(either("Grátis desta empresa", "Créditos gratuitos desta empresa")).fill("5");
  await button(page, either("Salvar os limites", "Salvar limites")).click();
  await expect(page.getByText(/80 créditos e 5 (grátis|gratuitos)/)).toBeVisible();
  await page.getByLabel(either("Máximo por dia desta empresa", "Limite diário desta empresa")).fill("muitos");
  await expect(page.getByText(/Use só um número inteiro|Informe um número inteiro/)).toBeVisible();
  await expect(button(page, either("Salvar os limites", "Salvar limites"))).toBeDisabled();
});
