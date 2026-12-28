import { ADMINS, ask, logIn, newCnpj } from "../api.js";
import { button, either, expect, tell, test } from "../fixtures.js";

test("the AI uses the credits of the company, and says when they are over", async ({
  page,
  owner,
  office: _,
}) => {
  await tell(page, "", 1);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();

  // Where they went
  await page.goto("/usage");
  await expect(page.getByText("28", { exact: true })).toBeVisible();
  await expect(page.getByText(either("Primeiros créditos", "Créditos iniciais"))).toBeVisible();
  await expect(page.getByText("+30")).toBeVisible();
  await expect(page.getByText("-2", { exact: true })).toBeVisible();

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
  await tell(page, "Qual é a receita deste mês?");
  await expect(page.getByText(/^Créditos insuficientes/).first()).toBeVisible();
  await page.goto("/usage");
  await expect(button(page, "Apoiar no GitHub")).toBeVisible();
  await expect(button(page, either("Pedir mais", "Solicitar créditos"))).toBeVisible();
  await page.goto("/services");
  await button(page, "Novo serviço").first().click();
  await expect(page).toHaveURL(/services\/new/);
});
