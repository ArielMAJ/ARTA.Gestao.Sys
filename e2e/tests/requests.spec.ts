import type { Page } from "@playwright/test";
import { button, expect, star, tell, test } from "../fixtures.js";

async function writeService(page: Page) {
  await page.goto("/services/new");
  await page.getByLabel("Cliente", { exact: true }).fill("Seu Zé");
  await page.getByRole("switch", { name: "Valor fechado" }).click();
  await page.getByLabel("Valor acordado").pressSequentially("60000");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  return page.url();
}

test("an invitation is corrected before it is made", async ({
  page,
  office: _,
}) => {
  await tell(page, "convide a Ana para a equipe");
  await expect(page.getByText("ana@example.com")).toBeVisible();
  await button(page, "Revisar").click();
  await page.getByLabel("E-mail").fill("ana.lima@example.com");
  await button(page, "Confirmar").click();
  await expect(button(page, "Concluir")).toBeVisible();
  await button(page, "Concluir").click();
  await page.goto("/team");
  await expect(page.getByText("ana.lima@example.com")).toBeVisible();
});

test("what is open is adjusted with words", async ({ page, office: _ }) => {
  await writeService(page);
  await button(page, "Editar").click();
  // In a previous version it was also outside of the editor
  await expect(page.getByLabel("Observações")).toBeVisible();
  // In a conversation about it
  await star(page).click();
  await page.getByLabel("Digite sua mensagem").fill("marca como pago");
  await button(page, "Enviar").click();
  await expect(page.getByText(/A lançar → Pago/)).toBeVisible();
  await button(page, "Salvar").last().click();
  // In a conversation the change stays, as saved
  await expect(button(page, "Descartar")).toBeHidden();
  await expect(page.getByText("Pago", { exact: true }).first()).toBeVisible();
});
