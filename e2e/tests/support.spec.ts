import { giveFeature } from "../api.js";
import { button, expect, star, test } from "../fixtures.js";

const JIRA_URL = process.env.JIRA_URL ?? "http://localhost:5006";
interface Item {
  key: string;
  summary: string;
  files: number;
  description: object;
}

/** What the team sees there */
const item = async (title: string): Promise<Item | undefined> =>
  ((await (await fetch(`${JIRA_URL}/test`)).json()) as Item[]).findLast(
    ({ summary }) => summary.includes(title)
  );
const asTeam = (key: string, change: { status?: string; comment?: string }) =>
  fetch(`${JIRA_URL}/test/${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });
/** The service asks Jira again only after this */
const NEXT_LOOK_MS = 21_000;

test("someone asks for help, and follows it until it is solved", async ({
  page,
  owner,
  office,
}) => {
  test.setTimeout(150_000);
  void office;
  await giveFeature("support", owner.email);
  const title = `Relatório em branco ${Math.random().toString(36).slice(2, 8)}`;
  await page.goto("/services");
  await expect(page.getByRole("heading", { name: "Serviços" })).toBeVisible();
  await page.goto("/support");
  await expect(page.getByText("Nenhum chamado")).toBeVisible();
  await button(page, "Abrir chamado").click();
  const what = page.getByLabel("O que aconteceu?");
  await expect(page.getByText("A equipe também recebe")).toBeVisible();
  await expect(button(page, "Enviar chamado")).toBeDisabled();
  await what.fill(title);
  // Closing it by mistake loses nothing
  await button(page, "Fechar").last().click();
  await expect(what).toHaveCount(0);
  await button(page, "Abrir chamado").click();
  await expect(what).toHaveValue(title);
  await button(page, "Enviar chamado").click();
  await expect(what).toHaveCount(0);
  const row = page.getByRole("link", { name: title });
  await expect(row).toContainText("Recebido");

  const sent = (await item(title))!;
  const details = JSON.stringify(sent.description);
  for (const known of [owner.email, "Guincho Boa Viagem", "GET /companies/"]) {
    expect(details).toContain(known);
  }

  await asTeam(sent.key, { status: "In Progress" });
  await asTeam(sent.key, { comment: "Parece ser do tamanho da foto" });
  await asTeam(sent.key, { comment: "/cliente Localizamos a falha." });
  await page.waitForTimeout(NEXT_LOOK_MS);
  await row.click();
  await expect(page.getByText("Localizamos a falha.")).toBeVisible();
  // The others are only for the team
  await expect(page.getByText("Parece ser do tamanho da foto")).toHaveCount(0);
  await expect(page.getByText("/cliente")).toHaveCount(0);
  await expect(page.getByText("Em análise")).toBeVisible();
  await page.getByLabel("Escreva para o suporte").fill("Obrigada!");
  await button(page, "Enviar").click();
  await expect(page.getByText("Obrigada!", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Escreva para o suporte")).toHaveValue("");

  await asTeam(sent.key, { comment: "/cliente Já é possível baixar." });
  await asTeam(sent.key, { status: "Done" });
  await page.waitForTimeout(NEXT_LOOK_MS);
  await page.goto("/");
  const notice = page.getByTestId("sheet");
  await expect(notice).toContainText("Seu chamado foi resolvido");
  await expect(notice).toContainText("Já é possível baixar.");
  await button(page, "Está funcionando").click();
  await expect(notice).toHaveCount(0);
  await page.goto("/support");
  await expect(row).toContainText("Resolvido");
  // It ended, so there is nothing more to write in it
  await row.click();
  await expect(page.getByText("Chamado encerrado")).toBeVisible();
  await expect(page.getByLabel("Escreva para o suporte")).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(notice).toHaveCount(0);
});

test("the assistant prepares a ticket, and only the person sends it", async ({
  page,
  owner,
  office,
}) => {
  void office;
  await giveFeature("support", owner.email);
  await page.goto("/");
  await star(page).click();
  const words = `O guincho não salva ${Math.random().toString(36).slice(2, 8)}`;
  await page.getByLabel(/Digite sua mensagem|Escreva/).last().fill(words);
  await page.keyboard.press("Enter");
  const send = button(page, "Enviar chamado");
  await expect(send).toBeVisible();
  await expect(page.getByText("Serviço com fotos não é salvo")).toBeVisible();
  await button(page, "Ajustar").click();
  const title = `Não salva ${words.slice(-6)}`;
  expect(await item(title)).toBeUndefined();
  await page.getByLabel("Assunto").fill(title);
  await send.click();
  await expect(page.getByText("Enviado", { exact: true })).toBeVisible();
  expect(await item(title)).toBeDefined();
  // It stays as it ended, and opens the ticket
  await page.reload();
  await page.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(/\/support\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Avisaremos você")).toBeVisible();
});

test("a plan without support says which ones have it", async ({
  page,
  owner,
  office,
}) => {
  await giveFeature("support", owner.email);
  await page.route(`**/companies/${office.id}/support`, (route) =>
    route.fulfill({ json: { is_allowed: false, days: null, tickets: [] } })
  );
  await page.goto("/support");
  await expect(page.getByText("Fale com a nossa equipe")).toBeVisible();
  await expect(page.getByText(/a partir do Essencial/)).toBeVisible();
  await expect(button(page, "Abrir chamado")).toHaveCount(0);
});

test("without the feature there is no support", async ({ page, office }) => {
  void office;
  await page.goto("/support");
  await expect(page).not.toHaveURL(/support/);
});
