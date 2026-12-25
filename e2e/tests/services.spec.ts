import { button, choose, expect, test } from "../fixtures.js";

test("a service gets its price while it is written", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  await choose(page, "Quem paga", "Seguros Norte");
  // The prices agreed with who pays come filled in
  await expect(page.getByLabel("Valor da saída")).toHaveValue("200,00");
  await page.getByLabel("Protocolo").fill("900123");
  await page.getByLabel("Placa").fill("abc1d23");
  await page.getByLabel("Km rodado").fill("340");
  await expect(page.getByTestId("total")).toHaveText(/1\.250,00/);
  await button(page, "Adicional, como patins").click();
  await page.getByLabel("Adicional", { exact: true }).fill("Patins");
  await page.getByLabel("Valor", { exact: true }).fill("250");
  await expect(page.getByTestId("total")).toHaveText(/1\.500,00/);
  await button(page, "Salvar").click();

  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("total")).toHaveText(/1\.500,00/);
  await page.getByRole("radio", { name: "Lançado" }).click();
  await page.goto("/services");
  await expect(page.getByText("ABC1D23")).toBeVisible();
  await expect(page.getByText("Lançado").last()).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("balance")).toHaveText(/1\.500,00/);
});

test("what wasn't saved is still there later", async ({ page, office: _ }) => {
  await page.goto("/services/new");
  await page.getByLabel("Protocolo").fill("777");
  await page.waitForTimeout(900);
  await page.goto("/");
  await page.goto("/services/new");
  await expect(page.getByLabel("Protocolo")).toHaveValue("777");
  await button(page, "Descartar").click();
  await expect(page.getByLabel("Protocolo")).toHaveValue("");
});

test("an expense goes out of the balance", async ({ page, office: _ }) => {
  await page.goto("/expenses");
  await button(page, "Nova despesa").click();
  await page.getByLabel("Valor", { exact: true }).fill("850");
  await choose(page, "Categoria", "Combustível");
  await button(page, "Salvar").click();
  await expect(page.getByText("1 despesa:")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("balance")).toHaveText(/850,00/);
});
