import type { Page } from "@playwright/test";
import { button, expect, test, star } from "../fixtures.js";

const TEXT = "Texto ou mensagem (opcional)";

async function send(page: Page, text: string) {
  await page.goto("/capture");
  await page.getByPlaceholder(TEXT).fill(text);
  await button(page, "Processar").click();
}

async function writeService(page: Page) {
  await page.goto("/services/new");
  await page.getByLabel("Cliente", { exact: true }).fill("Seu Zé");
  await page.getByRole("switch", { name: "Valor fechado" }).click();
  await page.getByLabel("Valor acordado").pressSequentially("60000");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  return page.url();
}

test("a change that is asked shows before and after, and waits for a yes", async ({
  page,
  office: _,
}) => {
  const service = await writeService(page);
  await send(page, "marca o serviço do Seu Zé como pago");
  await expect(page.getByText("Alteração de serviço")).toBeVisible();
  await expect(page.getByText(/A lançar → Pago/)).toBeVisible();
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/\/services$/);
  await page.goto(service);
  await expect(page.getByText("Pago", { exact: true }).first()).toBeVisible();

  await send(page, "exclua esse serviço");
  await expect(page.getByText("Exclusão", { exact: true })).toBeVisible();
  await button(page, "Confirmar").click();
  await expect(page.getByText("Operação concluída.")).toBeVisible();
  await page.goto("/services");
  await expect(page.getByText("Seu Zé")).toBeHidden();
});

test("an invitation is corrected before it is made", async ({
  page,
  office: _,
}) => {
  await send(page, "convide a Ana para a equipe");
  await expect(page.getByText("ana@example.com")).toBeVisible();
  await button(page, "Revisar").click();
  await page.getByLabel("E-mail").fill("ana.lima@example.com");
  await button(page, "Confirmar").click();
  await expect(button(page, "Concluir")).toBeVisible();
  await button(page, "Concluir").click();
  await page.goto("/team");
  await expect(page.getByText("ana.lima@example.com")).toBeVisible();
});

test("a question by audio or text has its answer", async ({
  page,
  office: _,
}) => {
  await send(page, "quanto entrou este mês?");
  await expect(page.getByText(/Aqui está o que encontrei/)).toBeVisible();
  await button(page, "Fechar").click();
  await expect(page.getByText(/Aqui está o que encontrei/)).toBeHidden();
});

test("what is registered is corrected in its own page", async ({
  page,
  office: _,
}) => {
  await send(page, "cadastra a Seguradora Sul");
  await expect(page.getByText("4 registros para revisão")).toBeVisible();
  await button(page, "Revisar").first().click();
  await expect(page).toHaveURL(/partners\/new/);
  const name = page.getByLabel("Nome", { exact: true });
  await expect(name).toHaveValue("Seguradora Sul");
  await name.fill("Seguradora Sul S.A.");
  await button(page, "Salvar").click();
  // Back to the others, without the one that was saved
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  await page.goto("/partners");
  await expect(page.getByText("Seguradora Sul S.A.")).toBeVisible();
});

test("what is open is adjusted with words", async ({ page, office: _ }) => {
  await writeService(page);
  await button(page, "Editar").click();
  // In a previous version it was also outside of the editor
  await expect(page.getByLabel("Observações")).toBeVisible();
  if (await button(page, "Ajustar com IA").count()) {
    await button(page, "Ajustar com IA").click();
    await page.getByLabel("Alteração solicitada").fill("marca como pago");
    await button(page, "Preparar alteração").click();
  } else {
    // In a conversation about it
    await star(page).click();
    await page.getByLabel("Digite sua mensagem").fill("marca como pago");
    await button(page, "Enviar").click();
  }
  await expect(page.getByText(/A lançar → Pago/)).toBeVisible();
  await button(page, "Salvar").last().click();
  // In a conversation the change stays, as saved
  await expect(button(page, "Descartar")).toBeHidden();
  await expect(page.getByText("Pago", { exact: true }).first()).toBeVisible();
});
