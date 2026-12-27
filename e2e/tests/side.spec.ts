import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.js";

const tab = (page: Page, name: string) => page.getByRole("tab", { name });

/** Where the page that comes in is, in each frame, from its place at the end */
const watch = async (page: Page, act: () => Promise<unknown>) => {
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const began = performance.now();
    const look = () => {
      const open = document.querySelector("[data-track] > :not([aria-hidden=true])");
      if (open) seen.push(Math.round(open.getBoundingClientRect().left));
      if (performance.now() - began < 1300) requestAnimationFrame(look);
    };
    look();
  });
  await act();
  await page.waitForTimeout(1400);
  return page.evaluate(() => (window as unknown as { seen: number[] }).seen);
};

const drag = async (page: Page, from: number, to: number, y = 420) => {
  const phone = await page.context().newCDPSession(page);
  const touch = (type: string, x?: number) =>
    phone.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await touch("touchStart", from);
  for (let step = 1; step <= 12; step++) {
    await touch("touchMove", from + ((to - from) * step) / 12);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd");
};

test.beforeEach(async ({ page, office: _ }, { project }) => {
  test.skip(project.name !== "phone", "Only a phone has them side by side");
  await page.goto("/");
  await expect(tab(page, "Serviços")).toBeVisible();
  const has = await page.locator("[data-track]").count();
  test.skip(!has, "This version changes pages at once");
});

test("the pages of the menu are side by side, and one slides to the other", async ({
  page,
  office: _,
}) => {
  const width = page.viewportSize()!.width;
  await page.waitForTimeout(500);
  const seen = await watch(page, () => tab(page, "Serviços").click());
  const moving = seen.slice(seen.findIndex((x) => x > width / 2));
  expect(moving.at(-1)).toBe(0);
  expect(new Set(moving).size).toBeGreaterThan(5);
  expect(moving.every((x, at) => !at || x <= moving[at - 1]), moving.join(" ")).toBe(true);
  // Back, from the other side
  const back = await watch(page, () => tab(page, "Início").click());
  expect(Math.min(...back)).toBeLessThan(-width / 2);
  expect(back.at(-1)).toBe(0);
  await expect(page.locator("[data-track] > *")).toHaveCount(1);
});

test("a finger takes from one page to the other", async ({ page, office: _ }) => {
  await tab(page, "Serviços").click();
  await expect(page).toHaveURL(/services/);
  await page.waitForTimeout(500);
  // Not enough: it stays
  await drag(page, 250, 215);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/services/);
  await drag(page, 330, 60);
  await expect(page).toHaveURL(/assistant/);
  await page.waitForTimeout(500);
  await drag(page, 330, 60);
  await expect(page).toHaveURL(/expenses/);
  await page.waitForTimeout(500);
  await drag(page, 60, 340);
  await expect(page).toHaveURL(/assistant/);
  await page.waitForTimeout(500);
  await expect(page.locator("[data-track] > *")).toHaveCount(1);
});

test("changing one's mind in the middle has no jumps", async ({ page, office: _ }) => {
  await page.waitForTimeout(500);
  await tab(page, "Serviços").click();
  await page.waitForTimeout(120);
  await tab(page, "Menu").click();
  await expect(page).toHaveURL(/more/);
  await page.waitForTimeout(700);
  await expect(page.locator("[data-track] > *")).toHaveCount(1);
  const [left] = await page
    .locator("[data-track] > *")
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().left));
  expect(left).toBe(0);
});
