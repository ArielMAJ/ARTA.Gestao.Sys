import { expect, test } from "../fixtures.js";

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
