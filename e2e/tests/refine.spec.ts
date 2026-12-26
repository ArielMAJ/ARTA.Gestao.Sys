import type { Page } from "@playwright/test";
import { ADMINS } from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

async function read(page: Page) {
  await page.goto("/capture");
  await page
    .getByPlaceholder("Texto ou mensagem (opcional)")
    .fill("a página de hoje");
  await button(page, "Processar").click();
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
}

async function adjust(page: Page, words: string) {
  await button(page, "Ajustar com IA").click();
  await page.getByLabel("Alteração solicitada").fill(words);
  await button(page, "Preparar alteração").click();
}

test("what waits for a yes is adjusted with words, and still waits", async ({
  page,
  office: _,
}) => {
  await read(page);
  await expect(button(page, "Ajustar com IA")).toBeHidden();
  await button(page, "Revisar").first().click();
  // What was corrected by hand isn't lost
  await page.getByLabel("Observações").fill("Ligar antes");
  await adjust(page, "foram 80 km");
  await expect(page.getByText("Ajustando com IA…")).toBeVisible();
  await expect(page.getByText(/340 → 80/)).toBeVisible();
  await expect(page.getByText("3 registros para revisão")).toBeVisible();

  // It is still there after leaving
  await page.goto("/");
  await expect(page.getByText(/3 registros para revisão/)).toBeVisible();
  await page.goto("/capture");
  await expect(page.getByText(/340 → 80/)).toBeVisible();

  await button(page, "Salvar").first().click();
  await expect(page.getByText("2 registros para revisão")).toBeVisible();
  await page.goto("/services");
  await page.getByText("ABC1D23").first().click();
  await expect(page.getByText("R$ 340,00").first()).toBeVisible();
  await expect(page.getByText("Ligar antes")).toBeVisible();
  // Only looking, without the button in the way
  await expect(button(page, "Ajustar com IA")).toBeHidden();
});

test("an expense that waits is adjusted in its fields", async ({
  page,
  office: _,
}) => {
  await read(page);
  await button(page, "Revisar").last().click();
  await adjust(page, "ainda falta pagar");
  await expect(page.getByText(/Sim → Não/)).toBeVisible();
});

test("the admin of the platform chooses the limits of the AI", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The admin has one login at a time");
  await enter(page, ADMINS.page);
  await page.goto("/platform");
  const longest = page.getByLabel("Duração máxima do áudio (segundos)");
  await expect(longest).toHaveValue("60");
  await longest.fill("500");
  await expect(page.getByText("Informe um valor de 5 a 120.")).toBeVisible();
  await expect(button(page, "Salvar limites de envio")).toBeDisabled();
  await longest.fill("90");
  await button(page, "Salvar limites de envio").click();
  await expect(page.getByText("Limites de envio atualizados.")).toBeVisible();
  await longest.fill("60");
  await button(page, "Salvar limites de envio").click();
  await expect(longest).toHaveValue("60");
});

test("says what the system does, and how to reach who makes it", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByText("Sobre este sistema").click();
  await expect(
    page.getByText("Menos papelada. Mais controle do seu negócio.")
  ).toBeVisible();
  await expect(page.getByText(/ariel\.menezes@artadevs\.tech/)).toBeVisible();
  await expect(button(page, "Relatar problema")).toBeVisible();
  await expect(button(page, "Sugerir recurso")).toBeVisible();
  await expect(page.getByText(/administradores/i)).toBeHidden();
});
