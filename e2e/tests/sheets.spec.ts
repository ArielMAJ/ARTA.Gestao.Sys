import type { Page } from "@playwright/test";
import { button, expect, openAdd, test } from "../fixtures.js";

const sheet = (page: Page) => page.getByTestId("sheet");
const top = async (page: Page) => (await sheet(page).boundingBox())!.y;

/** Where the top of the sheet is, in each frame while something happens. */
async function follow(page: Page, act: () => Promise<unknown>) {
  await page.evaluate(() => {
    const places: number[] = [];
    Object.assign(window, { places, isFollowing: true });
    const look = () => {
      const one = document.querySelector("[data-testid=sheet]");
      if (one) places.push(one.getBoundingClientRect().top);
      if ((window as never as { isFollowing: boolean }).isFollowing) {
        requestAnimationFrame(look);
      }
    };
    look();
  });
  await act();
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const all = window as never as { places: number[]; isFollowing: boolean };
    all.isFollowing = false;
    return all.places;
  });
}

/** Holds it by its top. Stops before letting go, so that it isn't a flick. */
async function drag(page: Page, share: number, isQuick = false) {
  const box = (await sheet(page).boundingBox())!;
  const [x, y] = [box.x + 60, box.y + 24];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * share, { steps: isQuick ? 3 : 10 });
  if (!isQuick) await page.waitForTimeout(150);
  await page.mouse.up();
}

/** The companies of the person, over the first page */
const companies = (page: Page) => button(page, /Trocar de empresa$/);

async function open(page: Page) {
  await companies(page).click();
  await expect(sheet(page)).toBeVisible();
  await page.waitForTimeout(500);
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a sheet goes up from the bottom, and closes going down", async ({
    page,
    office: _,
  }) => {
    const up = await follow(page, () => companies(page).click());
    // Many steps between one and the other, and always up
    expect(new Set(up).size).toBeGreaterThan(5);
    expect(up).toEqual([...up].sort((a, b) => b - a));
    const down = await follow(page, () => button(page, "Fechar").last().click());
    expect(new Set(down).size).toBeGreaterThan(5);
    expect(down).toEqual([...down].sort((a, b) => a - b));
    expect(down.at(-1)).toBeGreaterThan(780);
    await expect(sheet(page)).toHaveCount(0);
  });

  test("a sheet is dragged down by its top", async ({ page, office: _ }) => {
    await open(page);
    const before = await top(page);
    await drag(page, 0.2);
    await expect.poll(() => top(page)).toBeCloseTo(before, 0);
    await drag(page, 0.6);
    await expect(sheet(page)).toHaveCount(0);
    await open(page);
    await drag(page, 0.15, true);
    await expect(sheet(page)).toHaveCount(0);
  });

  test("one that opens over another closes alone", async ({
    page,
    office: _,
  }) => {
    await page.goto("/expenses");
    await button(page, "Nova despesa").first().click();
    await expect(sheet(page)).toHaveCount(1);
    await button(page, /calendário/i).click();
    await expect(sheet(page)).toHaveCount(2);
    await button(page, "Ontem").click();
    await expect(sheet(page)).toHaveCount(1);
    await expect(page.getByLabel("Valor").first()).toBeVisible();
  });
});

test("what is written while a menu still leaves isn't lost", async ({
  page,
  office: _,
}) => {
  test.skip(await openAdd(page), "The star opens a page, and not a menu");
  await button(page, "Nova despesa").click();
  const amount = page.getByLabel("Valor", { exact: true });
  // Until after the menu is gone
  await amount.pressSequentially("85050", { delay: 150 });
  await expect(amount).toHaveValue("850,50");
  await expect(amount).toBeFocused();
});

test("the focus goes back to what opened a sheet", async ({
  page,
  office: _,
}) => {
  await companies(page).focus();
  await page.keyboard.press("Enter");
  await expect(sheet(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(companies(page)).toBeFocused();
});

test("the app opens for who asked for less movement", async ({
  page,
  office: _,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await companies(page).click();
  await expect(sheet(page)).toBeVisible();
  await button(page, "Fechar").last().click();
  await expect(sheet(page)).toHaveCount(0);
});

test.describe("with a finger", () => {
  /** Stops before letting go, so that it isn't a flick */
  async function finger(page: Page, y: number, by: number, x = 200) {
    const phone = await page.context().newCDPSession(page);
    const touch = (type: string, at?: number) =>
      phone.send("Input.dispatchTouchEvent", {
        type: type as "touchStart",
        touchPoints: at === undefined ? [] : [{ x, y: at }],
      });
    await touch("touchStart", y);
    for (let step = 1; step <= 12; step++) {
      await touch("touchMove", y + (by * step) / 12);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(150);
    await touch("touchEnd");
    await page.waitForTimeout(600);
  }

  test("a sheet goes up to almost the whole page, and down by any part of it", async ({
    page,
    office: _,
  }, { project }) => {
    test.skip(project.name !== "phone");
    await open(page);
    test.skip(!(await page.locator("[data-anywhere]").count()), "This version is only dragged by its top");
    const height = page.viewportSize()!.height;
    const before = await top(page);
    const low = (before + height) / 2;
    // A little isn't enough
    await finger(page, low, -40);
    expect(await top(page)).toBeCloseTo(before, 0);
    const up = await follow(page, () => finger(page, low, -(before - height * 0.06) * 0.7));
    expect(new Set(up).size).toBeGreaterThan(8);
    expect(up.every((now, at) => !at || now <= up[at - 1] + 1), up.join(" ")).toBe(true);
    expect(await top(page)).toBeCloseTo(height * 0.06, -1);
    await expect(button(page, "Fechar").last()).toBeInViewport();
    // Back to its own size, and then out
    await finger(page, 300, before * 0.7);
    expect(await top(page)).toBeCloseTo(before, 0);
    await finger(page, low, (height - before) * 0.6);
    await expect(sheet(page)).toHaveCount(0);
    // And it begins again with its own size
    await open(page);
    expect(await top(page)).toBeCloseTo(before, 0);
  });

  test("a list inside still scrolls, and moves the sheet only from its beginning", async ({
    page,
    office: _,
  }, { project }) => {
    test.skip(project.name !== "phone");
    await page.setViewportSize({ width: 390, height: 340 });
    await page.goto("/expenses");
    await button(page, "Nova despesa").first().click();
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(500);
    test.skip(!(await page.locator("[data-anywhere]").count()), "This version is only dragged by its top");
    const before = await top(page);
    const scrolled = () =>
      sheet(page).evaluate((one) =>
        Math.max(...[...one.querySelectorAll("*")].map(({ scrollTop }) => scrollTop))
      );
    await finger(page, 220, -120, 30);
    expect(await scrolled()).toBeGreaterThan(40);
    expect(await top(page)).toBeCloseTo(before, 0);
    // Less than what was scrolled
    await finger(page, 130, 30, 30);
    expect(await top(page)).toBeCloseTo(before, 0);
    await expect(sheet(page)).toHaveCount(1);
    await sheet(page).evaluate((one) => one.querySelectorAll("*").forEach((at) => (at.scrollTop = 0)));
    await finger(page, 120, 200, 30);
    await expect(sheet(page)).toHaveCount(0);
  });
});
