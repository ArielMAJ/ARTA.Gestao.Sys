import type { Page } from "@playwright/test";
import { button, expect, test, tell } from "../fixtures.js";

/** Measured in Chrome 133 of an Android 16 */
const KEYBOARD = 312;

/**
 * What an Android does when its keyboard opens. A page that asks for it gets smaller. In
 * any other, only what is seen of it does: it goes down to the field, and `scrollTo` doesn't
 * bring it back.
 */
const openKeyboard = async (page: Page) => {
  const { width, height } = page.viewportSize()!;
  if (await page.locator("meta[name=viewport][content*=resizes-content]").count()) {
    await page.setViewportSize({ width, height: height - KEYBOARD });
  } else {
    await page.evaluate((covered) => {
      const area = window.visualViewport!;
      const seen = area.height - covered;
      for (const [name, value] of Object.entries({ height: seen, offsetTop: covered, pageTop: covered })) {
        Object.defineProperty(area, name, { get: () => value });
      }
      area.dispatchEvent(new Event("resize"));
      area.dispatchEvent(new Event("scroll"));
    }, KEYBOARD);
  }
  return async () => page.setViewportSize({ width, height });
};

/** Where something is in what is seen of the page, in each frame */
const watch = async (page: Page, what: string, act: () => Promise<unknown>) => {
  await page.evaluate((what) => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const began = performance.now();
    const look = () => {
      const top = document.querySelector(what)!.getBoundingClientRect().top;
      seen.push(Math.round(top - window.visualViewport!.offsetTop));
      if (performance.now() - began < 900) requestAnimationFrame(look);
    };
    look();
  }, what);
  await act();
  await page.waitForTimeout(1000);
  return page.evaluate(() => (window as unknown as { seen: number[] }).seen);
};
const oneWay = (seen: number[], way: 1 | -1) =>
  seen.every((now, at) => !at || (now - seen[at - 1]) * way >= -1);

const HEADER = "[data-floats]";
const BOX = "textarea";

test.beforeEach(({}, { project }) => {
  test.skip(project.name !== "phone");
});

test("a new conversation stays in sight when the keyboard of an Android opens", async ({
  page,
  office: _,
}) => {
  await page.goto("/assistant");
  const box = page.getByLabel("Digite sua mensagem");
  await expect(page.locator("[data-ways]")).toBeVisible();
  await page.waitForTimeout(500);
  const height = page.viewportSize()!.height;
  const before = (await box.boundingBox())!.y;
  await box.tap();
  let close = async () => {};
  const header = await watch(page, HEADER, async () => {
    close = await openKeyboard(page);
  });
  // The top never leaves the screen, not even for a moment
  expect(new Set(header), header.join(" ")).toEqual(new Set([0]));
  const { y, height: tall } = (await box.boundingBox())!;
  expect(y + tall).toBeLessThan(height - KEYBOARD);
  expect(y + tall).toBeGreaterThan(height - KEYBOARD - 110);
  // The ways to begin are right over it, and the menu gives its place
  const way = page.locator("[data-ways] > :last-child");
  await expect(way).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("tab", { name: "Despesas" })).toHaveCount(0);

  await box.pressSequentially("ola");
  const down = await watch(page, BOX, close);
  expect(oneWay(down, 1), down.join(" ")).toBe(true);
  expect(Math.abs((await box.boundingBox())!.y - before)).toBeLessThan(2);
  await expect(page.getByRole("tab", { name: "Despesas" })).toBeVisible();
  await expect(box).toHaveValue("ola");
  // The button of the phone closed it, so the next press opens it again
  await expect(box).not.toBeFocused();

  await box.tap();
  const up = await watch(page, BOX, () => openKeyboard(page));
  expect(oneWay(up, -1), up.join(" ")).toBe(true);
});

test("the last message stays over the keyboard of an Android", async ({
  page,
  office: _,
}) => {
  await tell(page, "Uma pergunta com muitas palavras. ".repeat(24));
  const text = page.getByText("Fontes: resumo do mês").last();
  await expect(text).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);
  const box = page.getByLabel("Digite sua mensagem");
  await box.tap();
  const header = await watch(page, HEADER, () => openKeyboard(page));
  expect(new Set(header), header.join(" ")).toEqual(new Set([0]));
  await expect(text).toBeInViewport({ ratio: 1 });
  const last = (await text.boundingBox())!;
  expect(last.y + last.height).toBeLessThan((await box.boundingBox())!.y);
});

test("the menu also goes away when the field was already chosen", async ({
  page,
  office: _,
}) => {
  await page.goto("/assistant");
  await expect(page.locator("[data-ways]")).toBeVisible();
  // Without a finger, so without a keyboard yet
  await page.getByLabel("Digite sua mensagem").focus();
  await page.waitForTimeout(1200);
  const menu = page.getByRole("tab", { name: "Despesas" });
  await expect(menu).toBeVisible();
  const close = await openKeyboard(page);
  await expect(menu).toHaveCount(0);
  await close();
  await expect(menu).toBeVisible();
});

test("sharing the screen with another app doesn't hide the menu", async ({
  page,
  office: _,
}) => {
  await page.goto("/assistant");
  await expect(page.locator("[data-ways]")).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: height - KEYBOARD });
  await page.waitForTimeout(400);
  await expect(page.getByRole("tab", { name: "Despesas" })).toBeVisible();
  await page.getByLabel("Digite sua mensagem").tap();
  await page.waitForTimeout(400);
  await expect(page.getByRole("tab", { name: "Despesas" })).toBeVisible();
  await expect(button(page, "Enviar").or(button(page, "Gravar áudio")).first()).toBeVisible();
});
