import { ADMINS } from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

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
    page.getByText("Fale com quem desenvolve")
  ).toBeVisible();
  await expect(page.getByText(/ariel\.menezes@artadevs\.tech/)).toBeVisible();
  await expect(page.getByText(/administradores/i)).toBeHidden();
});
