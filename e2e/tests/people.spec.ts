import { ADMINS, ask, newCompany, newPerson, register } from "../api.js";
import { button, either, enter, expect, test } from "../fixtures.js";

test("who is invited only sees their own services and the shared ones", async ({
  page,
  office,
  browser,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const { id } = await ask<{ id: string }>(
    "POST",
    `/companies/${office.id}/services`,
    {
      form_id: office.forms[0].id,
      date: today,
      status: "done",
      values: { protocol: "SEGREDO1", exit_fee: 200 },
      extras: [],
    },
    office.token
  ).catch(async () => {
    // The login of the browser ended the one of the API
    const token = await page.evaluate(() => {
      const kept = Object.values(localStorage).find((one) => /^ey/.test(one));
      return kept ?? "";
    });
    office.token = token;
    return ask<{ id: string }>(
      "POST",
      `/companies/${office.id}/services`,
      {
        form_id: office.forms[0].id,
        date: today,
        status: "done",
        values: { protocol: "SEGREDO1", exit_fee: 200 },
        extras: [],
      },
      token
    );
  });

  const driver = newPerson("Pedro Motorista");
  await page.goto("/team");
  await button(page, "Convidar").click();
  await page.getByLabel("E-mail").fill(driver.email);
  await button(page, "Convidar").last().click();
  const link = await page.getByLabel("Link do convite").inputValue();

  const other = await browser.newContext({ locale: "pt-BR" });
  const theirs = await other.newPage();
  await register(driver);
  await enter(theirs, driver);
  await theirs.goto(link);
  await button(theirs, "Aceitar convite").click();
  await expect(theirs.getByText("Guincho Boa Viagem").first()).toBeVisible();
  await theirs.goto("/services");
  await expect(theirs.getByText(either("Nenhum serviço neste mês", "Nenhum serviço encontrado"))).toBeVisible();
  await theirs.goto("/settings");
  // Of the company, only the payers and what they deleted
  await expect(theirs.getByRole("link", { name: "Pagadores", exact: true })).toBeVisible();
  await expect(theirs.getByRole("link")).toHaveCount(2);
  for (const path of ["company", "forms", "forms/new", "categories", "vocabulary"]) {
    await theirs.goto(`/settings/${path}`);
    await expect(theirs).toHaveURL(/\/settings$/);
  }
  await theirs.goto("/history");
  await expect(theirs).not.toHaveURL(/history/);
  await theirs.goto(`/services/${id}`);
  await expect(theirs.getByText("SEGREDO1")).toBeHidden();

  await page.goto(`/services/${id}`);
  await button(page, /^(Quem da equipe vê|Acesso ao serviço)/).click();
  await page.getByRole("switch", { name: "Pedro Motorista" }).click();
  await button(page, "Salvar").click();
  await theirs.reload();
  await expect(theirs.getByText("SEGREDO1")).toBeVisible();
  await expect(button(theirs, "Editar")).toBeHidden();
  await other.close();
});

test("the admin of the platform sees a company, and changes nothing", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The admin has one login at a time");
  const name = `Reboque ${Date.now()}`;
  await newCompany(newPerson("Joana Dona"), name);
  await enter(page, ADMINS.page);
  await page.goto("/platform");
  await page.getByPlaceholder(either("Procurar por nome ou CNPJ", "Pesquisar por nome ou CNPJ")).fill(name);
  await expect(button(page, either("Ver", "Consultar"))).toHaveCount(1);
  await button(page, either("Ver", "Consultar")).click();
  await expect(page.getByText(either("O mês da empresa", "Resumo do mês"))).toBeVisible();
  await expect(page.getByText(/Visita da plataforma|Consulta da plataforma/)).toBeVisible();
  await page.getByRole("tab", { name: "Serviços" }).click();
  await expect(page.getByText(either("Nenhum serviço neste mês", "Nenhum serviço encontrado"))).toBeVisible();
  await expect(button(page, "Novo serviço")).toBeHidden();
});

test("who isn't an admin doesn't open the platform", async ({
  page,
  office: _,
}) => {
  await page.goto("/platform");
  await expect(page.getByText(/Todas as empresas|Empresas/)).toBeHidden();
});
