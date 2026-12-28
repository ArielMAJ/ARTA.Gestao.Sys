import { asAdmin, ask, giveFeature, sell } from "../api.js";
import { button, expect, star, tell, test, isAt } from "../fixtures.js";

interface Rules {
  rules: { allowance_period: string };
}

test("what the AI used is seen in bars, and credits only go on when someone says so", async ({
  page,
  owner,
  office: { id },
}) => {
  // Nobody has something that comes back in the other tests, so they don't notice it
  const { rules } = await asAdmin<Rules>("GET", "credits");
  await asAdmin("PUT", "credits", { ...rules, allowance_period: "week" });
  await asAdmin("PUT", `companies/${id}/credits`, {
    allowance: 10,
    session_allowance: 2,
  });
  await giveFeature("plans", owner.email);

  await page.goto("/usage");
  const session = page.getByRole("meter", { name: "Sua sessão atual" });
  const week = page.getByRole("meter", { name: "Semana da empresa" });
  await expect(session).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByText("Inicia no próximo uso")).toBeVisible();
  const extras = page.getByRole("switch", { name: "Créditos extras" });
  await expect(extras).toBeChecked();
  // The switch moves at once, and leaving before it is saved would lose it
  const saved = page.waitForResponse(
    (one) => one.request().method() === "PUT" && one.url().endsWith("/spending")
  );
  await extras.click();
  expect((await saved).ok()).toBe(true);
  await expect(extras).not.toBeChecked();
  // No amount of anything, only how much was used
  await expect(page.getByText(/\d+ créditos/)).toHaveCount(0);

  await tell(page, "", 1);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();

  // The session ended, and not the week
  await page.goto("/expenses");
  await star(page).click();
  const notice = page.getByText(/^Limite da sessão atingido/);
  await expect(notice).toBeVisible();
  await expect(notice).toBeInViewport({ ratio: 1 });
  await button(page, "Continuar com créditos extras").click();
  await expect(notice).toBeHidden();

  await page.goto("/usage");
  await expect(session).toHaveAttribute("aria-valuenow", "100");
  await expect(week).toHaveAttribute("aria-valuenow", "20");
  await expect(page.getByRole("meter", { name: owner.name })).toHaveAttribute(
    "aria-valuenow",
    "20"
  );
  await button(page, "Limite de gasto").click();
  await page.getByLabel("Máximo por mês").fill("7");
  await button(page, "Salvar").click();
  await expect(page.getByText("Máximo de 7 por mês")).toBeVisible();
});

test("when the AI stops, the way to a plan opens, and what was written stays", async ({
  page,
  owner,
  office: { id },
}) => {
  await sell();
  const { rules } = await asAdmin<Rules>("GET", "credits");
  await asAdmin("PUT", "credits", { ...rules, allowance_period: "week" });
  await asAdmin("PUT", `companies/${id}/credits`, {
    allowance: 10,
    session_allowance: 2,
  });
  await giveFeature("plans", owner.email);
  await page.goto("/assistant");
  const token = await page.evaluate(
    () => localStorage.getItem("gestao.session")!
  );
  const spending = `/companies/${id}/credits/spending`;
  await ask("PUT", spending, { enabled: false, monthly_limit: null }, token);
  // Until the two of the session are used
  const title = page.getByRole("dialog").getByText("Limite da sessão atingido");
  await expect(async () => {
    await page.getByLabel("Digite sua mensagem").fill("Quanto gastei?");
    await button(page, "Enviar").click();
    await expect(title).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });

  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/^Renova .*O Essencial tem 6,5x o uso da IA/)).toBeVisible();
  await expect(sheet.getByText("R$ 59")).toBeVisible();
  await expect(
    sheet.getByRole("button", { name: "Continuar com créditos extras" })
  ).toBeVisible();
  await button(page, "Agora não").click();
  await expect(sheet).toBeHidden();
  // It says there what happened too, and it can be sent again
  await button(page, "Tentar novamente").click();
  await expect(title).toBeVisible();
  // Closing it doesn't lose the way to go on
  await button(page, "Agora não").click();
  await expect(sheet).toBeHidden();
  await button(page, "Ver opções").click();
  await expect(title).toBeVisible();
  await button(page, "Ver planos").last().click();
  await expect(page).toHaveURL(/\/plans$/);
  await expect(page.getByText("Essencial").first()).toBeVisible();
});

test("close to the limit, one line says it, and shows how much is left", async ({
  page,
  owner,
  office: { id },
}) => {
  const { rules } = await asAdmin<Rules>("GET", "credits");
  await asAdmin("PUT", "credits", { ...rules, allowance_period: "week" });
  await asAdmin("PUT", `companies/${id}/credits`, { allowance: 5 });
  await giveFeature("plans", owner.email);
  const line = button(page, /^\W*Uso da IA: 80% do limite da semana/);
  await tell(page, "", 1);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  await page.goto("/expenses");
  await star(page).click();
  await expect(isAt(page)).toBeVisible();
  await expect(page.getByText(/^Uso da IA/)).toHaveCount(0);

  await tell(page, "", 1);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  await page.goto("/expenses");
  await star(page).click();
  const before = button(page, /IA: 80% utilizado/);
  await expect(line.or(before)).toBeVisible();
  test.skip((await before.count()) > 0, "This version always says it");
  await line.click();
  await expect(
    page.getByRole("meter", { name: "Semana da empresa" })
  ).toHaveAttribute("aria-valuenow", "80");
});
