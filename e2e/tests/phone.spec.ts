import { button, choose, expect, test } from "../fixtures.js";

test("an expense is two presses away, and can be undone", async ({
  page,
  office: _,
}) => {
  // From any page, without going to another one
  await page.goto("/services");
  await button(page, "Anotar").click();
  await button(page, "Nova despesa").click();
  const save = button(page, "Salvar");
  await expect(save).toBeInViewport({ ratio: 1 });
  // The numbers come in from the right
  await page.getByLabel("Valor", { exact: true }).pressSequentially("85050");
  await expect(page.getByLabel("Valor", { exact: true })).toHaveValue("850,50");
  await button(page, "Data: abrir o calendário").click();
  await button(page, "Hoje").click();
  await save.click();
  await expect(page.getByText("Escolha uma categoria.")).toBeVisible();
  await choose(page, "Categoria", "Combustível");
  await save.click();
  await expect(page.getByText("Despesa salva")).toBeVisible();
  await expect(page).toHaveURL(/services$/);

  await page.goto("/expenses");
  await page.getByText("Combustível").first().click();
  await button(page, "Excluir").click();
  await expect(page.getByText("Nenhuma despesa aqui")).toBeVisible();
  await button(page, "Desfazer").click();
  await expect(page.getByText("1 despesa:")).toBeVisible();
});

test("an empty service isn't saved", async ({ page, office: _ }) => {
  await page.goto("/services/new");
  const save = button(page, "Salvar");
  await expect(save).toBeInViewport();
  await save.click();
  await expect(page.getByText(/Diga quem paga.*Preencha o valor/)).toBeVisible();
  await page.getByRole("switch", { name: "Valor fechado" }).click();
  await page.getByLabel("Valor combinado").pressSequentially("60000");
  await expect(page.getByText("Preencha o valor.")).toBeHidden();
  await page.getByLabel("Cliente", { exact: true }).fill("Seu Zé");
  await save.click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("total")).toHaveText(/600,00/);
});

test("a payer that is missing is registered on the way", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  await page.getByLabel("Cliente", { exact: true }).fill("Seu Zé");
  await button(page, /^Quem paga: /).click();
  await button(page, "Novo pagador").click();
  await page.getByLabel("Nome", { exact: true }).fill("Locadora Sul");
  await page
    .getByRole("textbox", { name: "Valor da saída" })
    .first()
    .fill("180,00");
  await button(page, "Salvar").click();
  // Back to the same service, with it chosen and its price
  await expect(button(page, "Quem paga: Locadora Sul")).toBeVisible();
  await expect(page.getByLabel("Cliente", { exact: true })).toHaveValue(
    "Seu Zé"
  );
  await expect(
    page.getByRole("textbox", { name: "Valor da saída" })
  ).toHaveValue("180,00");
});

test("the status stays where it was put, also when it is slow", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  await choose(page, "Quem paga", "Seguros Norte");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await page.route("**/companies/**", async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await page.getByRole("radio", { name: "Lançado" }).click();
  await page.getByRole("radio", { name: "Pago" }).click();
  await page.waitForTimeout(100);
  for (let look = 0; look < 30; look++) {
    await expect(page.getByRole("radio", { checked: true })).toHaveText("Pago", {
      timeout: 1,
    });
    await page.waitForTimeout(80);
  }
  await page.reload();
  await expect(page.getByRole("radio", { checked: true })).toHaveText("Pago");
});

test("the history says who did what, and brings it back", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  await choose(page, "Quem paga", "Seguros Norte");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await button(page, "Excluir").click();
  await expect(page.getByText("Nenhum serviço neste mês")).toBeVisible();

  await page.goto("/history");
  await expect(page.getByText("Joana Dona cadastrou a empresa")).toBeVisible();
  await button(page, "Excluiu").click();
  await expect(page.getByText("Joana Dona cadastrou a empresa")).toBeHidden();
  await expect(page.getByText("Joana Dona excluiu um serviço")).toBeVisible();
  await button(page, "Restaurar").click();
  await expect(button(page, "Restaurar")).toBeHidden();
  await page.goto("/services");
  await expect(page.getByText("Guincho · Seguros Norte")).toBeVisible();
});

test("a deleted company can come back", async ({ page, office: _ }) => {
  await page.goto("/settings");
  const cnpj = (await page.getByText(/^CNPJ /).innerText()).slice(5);
  await button(page, "Excluir empresa").click();
  await page.getByLabel(/^Escreva/).fill(cnpj);
  await button(page, "Excluir empresa").last().click();
  await expect(page.getByText("Empresas excluídas")).toBeVisible();
  await button(page, "Restaurar").click();
  await expect(page.getByText("O mês da empresa")).toBeVisible();
});

test("someone only speaks, and the AI finds out what it is", async ({
  page,
  isMobile,
  office: _,
}) => {
  // The computer has no camera button, and here the photo is enough
  await page.goto("/");
  await button(page, "Anotar").click();
  const chooser = page.waitForEvent("filechooser");
  await button(page, isMobile ? "Galeria" : "Fotografar").last().click();
  await (await chooser).setFiles("notebook.png");
  // Nothing else to press
  await expect(page.getByText("3 para conferir")).toBeVisible();
});

test("a link is sent with what the device has", async ({ page, office: _ }) => {
  await page.addInitScript(() => {
    const sent: object[] = [];
    Object.assign(window, { sent });
    Object.assign(navigator, {
      share: async (what: object) => void sent.push(what),
    });
  });
  await page.goto("/team?invite=yes");
  await page.getByLabel("E-mail").fill(`x${Date.now()}@example.com`);
  await button(page, "Convidar").last().click();
  await button(page, "Enviar").click();
  const [sent] = await page.evaluate(
    () => (window as unknown as { sent: { url: string }[] }).sent
  );
  expect(sent.url).toMatch(/invite#token=/);
});

test("the colors of the company are circles", async ({ page, office: _ }) => {
  await page.goto("/settings");
  const all = page
    .getByRole("radiogroup", { name: "Cor da empresa" })
    .getByRole("radio");
  await expect(all).toHaveCount(16);
  const sizes = await all
    .evaluateAll((all) =>
      all.map((one) => {
        const { width, height } = one.firstElementChild!.getBoundingClientRect();
        return [width, height];
      })
    );
  for (const [width, height] of sizes) expect(width).toBe(height);
});

test("what is said can also change how the company works", async ({
  page,
  office: _,
}) => {
  await page.goto("/capture");
  await page
    .getByPlaceholder(/^Escreva/)
    .fill("cadastra a Seguradora Sul, saída 210");
  await button(page, "Ler e preencher").click();
  await expect(page.getByText("4 para conferir")).toBeVisible();
  await expect(page.getByText(/Valor da saída R\$.210,00/)).toBeVisible();
  for (const left of [3, 2, 1]) {
    await button(page, "Salvar").first().click();
    await expect(page.getByText(`${left} para conferir`)).toBeVisible();
  }
  await button(page, "Salvar").first().click();
  await expect(page).not.toHaveURL(/capture/);

  await page.goto("/settings");
  await expect(page.getByText("Fardas")).toBeVisible();
  await expect(page.getByText("Lavagem", { exact: true })).toBeVisible();
  await page.goto("/services/new");
  await expect(
    page.getByLabel("Número da apólice", { exact: true })
  ).toBeVisible();
  await choose(page, "Quem paga", "Seguradora Sul");
  await expect(
    page.getByRole("textbox", { name: "Valor da saída" })
  ).toHaveValue("210,00");
});
