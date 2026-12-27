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
