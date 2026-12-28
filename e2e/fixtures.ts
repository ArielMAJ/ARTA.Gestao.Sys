import { type Page, test as base, expect } from "@playwright/test";
import { type Account, type Office, newCompany, newPerson } from "./api.js";

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });

/** What a text is in the version that is live and in the next one. */
export const either = (...texts: string[]) =>
  new RegExp(
    `^(${texts.map((text) => text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|")})$`
  );

/** The star that opens the assistant: in the bar of a phone, or in the menu on the side.
 * A tab with this name on a computer is of the version before it. */
export const star = (page: Page) =>
  page.viewportSize()!.width < 900
    ? page.getByRole("tab", { name: "Assistente", exact: true })
    : button(page, "Assistente");

/** Opens where something new is written down. Says if it was with the star. */
export async function openAdd(page: Page): Promise<boolean> {
  const plus = button(page, either("Anotar", "Adicionar", "Novo registro"));
  await expect(star(page).or(plus).first()).toBeVisible();
  const hasStar = (await star(page).count()) > 0;
  await (hasStar ? star(page) : plus.first()).click();
  return hasStar;
}

/** Begins a conversation, with words and photos */
export async function tell(page: Page, text: string, photos = 0) {
  await page.goto("/assistant");
  if (photos) {
    const chooser = page.waitForEvent("filechooser");
    // On a phone, it is one of the options of "+"
    await button(page, either("Selecionar fotos", "Anexar")).first().click();
    if (await button(page, "Anexar").isVisible()) {
      await button(page, "Selecionar fotos").click();
    }
    await (await chooser).setFiles(Array(photos).fill("notebook.png"));
  }
  if (text) await page.getByLabel("Digite sua mensagem").fill(text);
  await button(page, "Enviar").click();
  await expect(page).toHaveURL(/chat=/);
}

export async function enter(page: Page, { email, password }: Account) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await button(page, "Entrar").click();
  await expect(page).not.toHaveURL(/login/);
}

export async function choose(page: Page, label: string, option: string) {
  // The page can already be in a dialog
  const before = await button(page, "Fechar").count();
  await button(page, new RegExp(`^${label}`)).last().click();
  // Some options have an explanation after the name
  const options = page.getByRole("button", { name: new RegExp(`^${option}`) });
  await options.last().click();
  // Until it closes, it is over the page
  await expect(button(page, "Fechar")).toHaveCount(before);
}

export const test = base.extend<{
  owner: Account;
  office: Office;
  noErrors: void;
}>({
  owner: async ({}, use) => use(newPerson("Joana Dona")),
  /** A company whose owner is already logged in, in the browser. */
  office: async ({ page, owner }, use) => {
    const office = await newCompany(owner);
    await enter(page, owner);
    await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();
    await use(office);
  },
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (/Content Security Policy|Maximum update/.test(message.text())) {
          errors.push(message.text());
        }
      });
      await use();
      expect(errors, "errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Where the assistant says that the person is. It was written, and now it is an icon */
export const isAt = (page: Page, type = "") =>
  page
    .getByLabel(new RegExp(`^Você está em: ${type}`))
    .or(page.getByText(new RegExp(`^Você está em: ${type}`)))
    .first();
