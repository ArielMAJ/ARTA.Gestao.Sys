import { button, expect, test } from "../fixtures.js";

const QUESTION = "Qual é a receita deste mês?";
const box = "Digite sua mensagem";

test("a conversation is written while someone looks, and is there later", async ({
  page,
  office: _,
}) => {
  await page.goto("/assistant");
  await page.getByLabel(box).fill("devagar, qual é a receita?");
  await button(page, "Enviar").click();
  await expect(page).toHaveURL(/chat=[0-9a-f-]{36}/);
  // Some words, before the end
  await expect(page.getByText("Aqui está", { exact: false }).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("o que encontrei.")).toBeHidden();
  await expect(page.getByText("o que encontrei.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Fontes: resumo do mês")).toBeVisible();

  const address = page.url();
  await page.reload();
  await expect(page.getByText("o que encontrei.")).toBeVisible();
  await page.goto("/assistant");
  await expect(page.getByText("o que encontrei.")).toBeHidden();
  await page.getByRole("link", { name: /a receita/ }).first().click();
  await expect(page).toHaveURL(address);
  await expect(page.getByText("o que encontrei.")).toBeVisible();
});

test("the answer goes on when the page is closed", async ({ page, context, office: _ }) => {
  await page.goto("/assistant");
  await page.getByLabel(box).fill("devagar, qual é a receita?");
  await button(page, "Enviar").click();
  await expect(page).toHaveURL(/chat=/);
  await page.waitForTimeout(1500);
  const address = page.url();
  await page.goto("about:blank");
  const later = await context.newPage();
  await later.goto(address);
  await expect(later.getByText("devagar, qual é a receita?").last()).toBeVisible();
  await expect(later.getByText("o que encontrei.")).toBeVisible({ timeout: 30_000 });
});

test("in another page, a notice says that the answer is ready", async ({ page, office: _ }) => {
  await page.goto("/assistant");
  await page.getByLabel(box).fill("devagar, qual é a receita?");
  await button(page, "Enviar").click();
  await expect(page).toHaveURL(/chat=/);
  await page.getByRole("tab", { name: "Serviços" }).click();
  await expect(page.getByText("A resposta do assistente está pronta.")).toBeVisible({
    timeout: 30_000,
  });
  await button(page, "Ver").click();
  await expect(page.getByText("o que encontrei.")).toBeVisible();
});

test("conversations get another name, are found and deleted", async ({ page, office: _ }) => {
  await page.goto("/assistant");
  await page.getByLabel(box).fill(QUESTION);
  await button(page, "Enviar").click();
  await expect(page.getByText("o que encontrei.")).toBeVisible();
  await button(page, "Nova conversa").click();
  await expect(page.getByText("o que encontrei.")).toBeHidden();
  await page.getByLabel(box).fill("Quais serviços estão a lançar?");
  await button(page, "Enviar").click();
  await expect(page.getByText("o que encontrei.")).toBeVisible();

  const openList = async () => {
    const show = button(page, "Conversas");
    if (await show.isVisible()) await show.click();
  };
  await openList();
  await button(page, /Opções de .*deste mês/).click();
  await page.getByLabel("Nome da conversa").fill("Receita de dezembro");
  await button(page, "Salvar").click();
  await page.getByLabel("Buscar conversas").fill("dezembro");
  await expect(page.getByRole("link", { name: /Receita de dezembro/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /a lançar/ })).toBeHidden();
  await button(page, "Opções de Receita de dezembro").click();
  await button(page, "Excluir").click();
  await expect(page.getByText("Não será possível recuperá-la.", { exact: false })).toBeVisible();
  await button(page, "Excluir").click();
  await expect(page.getByText("Nenhuma conversa encontrada.")).toBeVisible();
});

test("a draft that was saved isn't offered again", async ({ page, office: _ }) => {
  await page.goto("/assistant");
  await page.getByLabel(box).fill("Estou nas categorias. Cadastre Fardas");
  await button(page, "Enviar").click();
  await expect(page.getByText("Pronto para revisão.")).toBeVisible();
  await button(page, /^(Salvar|Confirmar|Aplicar|Cadastrar)/).first().click();
  await expect(page.getByText(/1 registro salvo|salvo/).first()).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByText("Pronto para revisão.")).toBeVisible();
  await expect(button(page, /^(Salvar|Confirmar|Aplicar|Cadastrar)/)).toHaveCount(0);
});
