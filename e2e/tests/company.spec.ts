import type { Page } from "@playwright/test";
import { button, expect, test, star } from "../fixtures.js";

const AREAS: [string, RegExp][] = [
  ["Dados da empresa", /\/settings\/company$/],
  ["Equipe", /\/team$/],
  ["Pagadores", /\/partners$/],
  ["Tipos de serviço", /\/settings\/forms$/],
  ["Categorias de despesa", /\/settings\/categories$/],
  ["Glossário da IA", /\/settings\/vocabulary$/],
  ["Histórico", /\/history$/],
  ["Consumo da IA", /\/usage$/],
  ["Itens excluídos", /\/deleted$/],
];
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

test("the menu is short, and the company has everything about it", async ({
  page,
  isMobile,
  office: _,
}) => {
  const current = page.getByRole("tab", { selected: true });
  if (!isMobile) {
    // With the star, the assistant is the button over them
    const hasStar = (await star(page).count()) > 0;
    await expect(page.getByRole("tab")).toHaveText([
      /Início$/,
      /Serviços$/,
      /Despesas$/,
      ...(hasStar ? [] : [/Assistente$/]),
      /Minha empresa$/,
    ]);
  }
  await page.goto("/settings");
  await expect(page.getByRole("link")).toHaveCount(AREAS.length);
  for (const [name, address] of AREAS) {
    await link(page, name).click();
    await expect(page).toHaveURL(address);
    await expect(page.getByRole("heading", { name }).first()).toBeVisible();
    await expect(current).toHaveText(isMobile ? /Menu$/ : /Minha empresa$/);
    await button(page, "Voltar").click();
    await expect(page).toHaveURL(/\/settings$/);
  }
});

test("on a phone, the menu opens each part of the company at once", async ({
  page,
  isMobile,
  office: _,
}) => {
  test.skip(!isMobile, "A computer has the menu on the side");
  await page.goto("/more");
  for (const [name, address] of AREAS) {
    await button(page, name).click();
    await expect(page).toHaveURL(address);
    await button(page, "Voltar").click();
    await expect(page).toHaveURL(/\/more$/);
  }
});

test("a page that was opened by its address goes back to where it is", async ({
  page,
  office: _,
}) => {
  await page.goto("/team");
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.goto("/settings/forms/new");
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/\/settings\/forms$/);
  await page.goto("/connections");
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/\/account$/);
});

test("what was just registered isn't in the way back", async ({
  page,
  office: _,
}) => {
  await page.goto("/settings");
  await link(page, "Pagadores").click();
  await button(page, "Novo pagador").click();
  await page.getByLabel("Nome", { exact: true }).fill("Locadora Nova");
  await button(page, "Salvar").click();
  await expect(page).toHaveURL(/\/partners$/);
  await expect(page.getByText("Locadora Nova")).toBeVisible();
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("the integrations are in the account", async ({ page, office: _ }) => {
  await page.goto("/account");
  await link(page, "Integrações").click();
  await expect(page).toHaveURL(/\/connections$/);
  await expect(page.getByText("Endereço do servidor")).toBeVisible();
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/\/account$/);
});

const NARROW: [string, string][] = [
  ["/partners/new", "Nome"],
  ["/account", "Idioma"],
  ["/new-company", "Nome da empresa"],
  ["/settings/company", "Cidade"],
];
test("a narrow page is in the middle, in line with its title", async ({
  page,
  isMobile,
  office: _,
}) => {
  test.skip(isMobile, "On a phone it takes the whole width");
  const menu = (await page.getByRole("tablist").boundingBox())!;
  // The menu has some room around what is in it
  const middle = (menu.x * 2 + menu.width + 1440) / 2;
  for (const [path, label] of NARROW) {
    await page.goto(path);
    const field =
      label === "Idioma"
        ? button(page, /^Idioma: /)
        : page.getByLabel(label, { exact: true });
    const { x, width } = (await field.boundingBox())!;
    expect(width, path).toBeLessThan(740);
    expect(Math.abs(x + width / 2 - middle), path).toBeLessThan(2);
    // The panel begins where the button to go back does, or the title
    const back = button(page, "Voltar");
    const isBack = (await back.count()) > 0;
    const starts = isBack
      ? // Without a box around it, what is in line is the arrow
        [back, back.locator("> *").first()]
      : [page.getByRole("heading").first()];
    const away = await Promise.all(
      starts.map(async (one) =>
        Math.abs(x - 17 - (await one.boundingBox())!.x)
      )
    );
    expect(Math.min(...away), path).toBeLessThan(2);
  }
});
