import type { Page } from "@playwright/test";
import { button, expect, openAdd, star, test } from "../fixtures.js";

const box = "Digite sua mensagem";
const three = "3 registros para revisão";

/** Only in the version that has it */
async function openStar(page: Page) {
  // The first page is about nothing in special, so it opens in its own
  await page.goto("/");
  test.skip(!(await openAdd(page)), "This version has no star");
  await expect(page.getByText("Olá, Joana. O que vamos registrar?")).toBeVisible();
}

test("a photo becomes records in a conversation, and they are saved there", async ({
  page,
  office: _,
}) => {
  await openStar(page);
  const chooser = page.waitForEvent("filechooser");
  await button(page, /Lançar uma despesa/).click();
  await (await chooser).setFiles("notebook.png");
  await expect(page).toHaveURL(/chat=[0-9a-f-]{36}/);
  // Read as a notebook: the assistant alone would only look at the month
  await expect(page.getByText(three)).toBeVisible();
  await button(page, /Salvar \d conferidos/).click();
  await expect(page.getByText("1 registro para revisão")).toBeVisible();
  await page.goto("/expenses");
  await expect(page.getByText(/Posto Exemplo/)).toBeVisible();
});

test("what is said goes at once, and can be given up", async ({
  page,
  office: _,
}) => {
  await openStar(page);
  const record = button(page, "Gravar áudio").last();
  await record.click();
  await expect(page.getByText(/0:01 \//)).toBeVisible();
  await button(page, "Cancelar").click();
  await expect(record).toBeVisible();
  await expect(page).not.toHaveURL(/chat=/);
  await record.click();
  await expect(page.getByText(/0:01 \//)).toBeVisible();
  await button(page, "Enviar").click();
  await expect(page.getByText(three)).toBeVisible();
});

test("holding the star records from any page", async ({ page, isMobile, office: _ }) => {
  test.skip(!isMobile, "On a computer it is a button of the menu");
  await openStar(page);
  await page.getByRole("tab", { name: "Serviços" }).click();
  await expect(page).toHaveURL(/services$/);
  const place = (await star(page).boundingBox())!;
  await page.mouse.move(place.x + place.width / 2, place.y + 28);
  await page.mouse.down();
  await expect(page.getByText(/0:01 \//)).toBeVisible();
  await page.mouse.up();
  await button(page, "Enviar").click();
  await expect(page.getByText(three)).toBeVisible();
  // Over the page where it was held, in the version that knows it
  if (!/assistant/.test(page.url())) return;
  // And pressing it in a conversation begins another one
  await star(page).click();
  await expect(page.getByText("Olá, Joana.", { exact: false })).toBeVisible();
});

test("speaking and sending have the same place, which doesn't move", async ({
  page,
  office: _,
}) => {
  await openStar(page);
  const place = (name: string) => button(page, name).last().boundingBox();
  // The page may still be coming in from the side
  await expect
    .poll(async () => (await place("Gravar áudio"))!.x + (await place("Gravar áudio"))!.width)
    .toBeLessThan(page.viewportSize()!.width);
  await page.waitForTimeout(500);
  const before = await place("Gravar áudio");
  await page.getByLabel(box).fill("oi");
  await expect(button(page, "Enviar")).toBeVisible();
  expect(await place("Enviar")).toEqual(before);
});
