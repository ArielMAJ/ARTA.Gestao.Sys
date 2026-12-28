import { button, choose, expect, test } from "../fixtures.js";

test("a service gets its price while it is written", async ({
  page,
  office: _,
}) => {
  await page.goto("/services/new");
  await choose(page, "(?:Quem paga|Pagador)", "Seguros Norte");
  // The prices agreed with who pays come filled in
  await expect(page.getByRole("textbox", { name: "Valor da saída" })).toHaveValue("200,00");
  await page.getByLabel("Protocolo", { exact: true }).fill("900123");
  await page.getByLabel("Placa", { exact: true }).fill("abc1d23");
  await page.getByRole("textbox", { name: "Km rodado" }).fill("340");
  await expect(page.getByTestId("total")).toHaveText(/1\.250,00/);
  await button(page, /^Adicional/).click();
  await page.getByRole("textbox", { name: "Adicional" }).fill("Patins");
  await page.getByLabel("Valor", { exact: true }).fill("250,00");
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
  await page.getByLabel("Protocolo", { exact: true }).fill("777");
  await page.waitForTimeout(900);
  await page.goto("/");
  await page.goto("/services/new");
  await expect(page.getByLabel("Protocolo", { exact: true })).toHaveValue("777");
  await button(page, "Descartar").click();
  await expect(page.getByLabel("Protocolo", { exact: true })).toHaveValue("");
});

test("an expense goes out of the balance", async ({ page, office: _ }) => {
  await page.goto("/expenses");
  await button(page, "Nova despesa").click();
  await page.getByLabel("Valor", { exact: true }).fill("850,00");
  await choose(page, "Categoria", "Combustível");
  await button(page, "Salvar").click();
  await expect(page.getByText("1 despesa:")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("balance")).toHaveText(/850,00/);
});
