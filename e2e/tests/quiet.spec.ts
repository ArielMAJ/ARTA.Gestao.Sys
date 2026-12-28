import type { Page } from "@playwright/test";
import { button, expect, test } from "../fixtures.js";

const box = "Digite sua mensagem";
const phone = "phone";

async function prepare(page: Page) {
  await page.goto("/assistant");
  await page.getByLabel(box).fill("Estou nas categorias. Cadastre Fardas");
  await button(page, "Enviar").click();
  await expect(button(page, "Salvar")).toBeVisible();
}

test("a card has one filled button, and the others are words in the same line", async ({
  page,
  office: _,
}, { project }) => {
  await prepare(page);
  const looks = await Promise.all(
    ["Descartar", "Revisar", "Salvar"].map((name) =>
      button(page, name).evaluate((element) => {
        const { y, height } = element.getBoundingClientRect();
        const { backgroundColor } = getComputedStyle(element.firstElementChild!);
        return { y, height, filled: backgroundColor !== "rgba(0, 0, 0, 0)" };
      })
    )
  );
  expect(looks.map(({ filled }) => filled)).toEqual([false, false, true]);
  expect(new Set(looks.map(({ y }) => y)).size).toBe(1);
  // They look small, and a finger still has all the room that it needs
  if (project.name === phone) {
    for (const { height } of looks) expect(height).toBeGreaterThanOrEqual(44);
  }
  // One alone doesn't need a title
  await expect(page.getByText(/registros? para revisão/)).toHaveCount(0);
});

test("a photo waits in the box for what is still going to be written", async ({
  page,
  office: _,
}, { project }) => {
  await page.goto("/assistant");
  const photos = button(page, "Selecionar fotos");
  if (project.name === phone) {
    const attach = button(page, "Anexar");
    await expect(photos).toHaveCount(0);
    await attach.click();
    await expect(photos).toBeVisible();
    await expect(button(page, "Tirar foto")).toBeVisible();
    // It closes with the keyboard, and by pressing anything else
    await page.keyboard.press("Escape");
    await expect(photos).toHaveCount(0);
    await attach.click();
    await expect(photos).toBeVisible();
    await page.getByText(/^Olá, /).click();
    await expect(photos).toHaveCount(0);
    await attach.click();
  }
  const chooser = page.waitForEvent("filechooser");
  await photos.click();
  await (await chooser).setFiles("notebook.png");
  await expect(page.getByLabel("Foto 1")).toBeVisible();
  await expect(page).not.toHaveURL(/chat=/);
  await page.getByLabel(box).fill("lance no cartão");
  await button(page, "Enviar").click();
  await expect(page.getByText("lance no cartão")).toBeVisible();
  await expect(page.getByLabel("Foto 1")).toHaveCount(0);
});
