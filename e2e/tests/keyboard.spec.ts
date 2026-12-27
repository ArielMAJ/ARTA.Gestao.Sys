import { devices } from "@playwright/test";
import { expect, test } from "../fixtures.js";

const { viewport, hasTouch, isMobile, deviceScaleFactor } = devices["iPhone 13"];
// Chrome, which has a bar of its own over the keyboard
const userAgent =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0.0.0 Mobile/15E148 Safari/604.1";
test.use({ viewport, userAgent, hasTouch, isMobile, deviceScaleFactor });

/**
 * What an iPhone does, from a recording of one: it moves the whole page up together with the
 * keyboard, says the final places long before that ends, and goes back when asked to.
 */
const KEYBOARD = 330;
const MOVED_MS = 380;

for (const pans of [KEYBOARD, KEYBOARD - 60]) {
test(`the conversation goes in one movement to the place over the keyboard, ${pans}`, async ({
  page,
  office: _,
}, { project }) => {
  test.skip(project.name !== "phone");
  await page.addInitScript(
    ([keyboard, ms, pans]) => {
      const area = window.visualViewport!;
      const full = () => document.documentElement.clientHeight;
      let covered = 0;
      let moved = 0;
      Object.defineProperty(area, "height", { get: () => full() - covered });
      Object.defineProperty(area, "offsetTop", { get: () => moved });
      Object.defineProperty(area, "pageTop", { get: () => moved });
      // It says it of the window too
      Object.defineProperty(window, "innerHeight", { get: () => full() - covered });
      let timer: ReturnType<typeof setTimeout>;
      const say = (next: number, top: number, after: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          covered = next;
          moved = top;
          area.dispatchEvent(new Event("resize"));
          area.dispatchEvent(new Event("scroll"));
        }, after);
      };
      const move = (to: number, isSmooth: boolean) => {
        const { style } = document.documentElement;
        style.transition = isSmooth ? `transform ${ms}ms cubic-bezier(0.38, 0.7, 0.125, 1) 30ms` : "none";
        style.transform = to ? `translateY(${-to}px)` : "none";
      };
      window.scrollTo = () => {
        move(0, false);
        moved = 0;
        // The page only hears of it later
        setTimeout(() => area.dispatchEvent(new Event("scroll")), 30);
      };
      document.addEventListener("focusin", () => {
        if (covered) return;
        move(pans, true);
        say(keyboard, pans, 100);
      });
      const close = () => {
        if (moved) move(0, true);
        say(0, 0, ms);
      };
      // The button of Chrome closes it, and the field is still chosen
      Object.assign(window, { closeKeyboard: close });
      document.addEventListener("focusout", close);
    },
    [KEYBOARD, MOVED_MS, pans]
  );
  await page.goto("/assistant");
  const box = page.getByLabel("Digite sua mensagem");
  await expect(box).toBeVisible();
  await page.waitForTimeout(500);
  const isNew = await page.locator("[data-page]").count();
  test.skip(!isNew, "This version moves by itself too");

  /** Where the field is in each frame */
  const watch = async (act: () => Promise<void>) => {
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      const began = performance.now();
      const look = () => {
        const field = document.querySelector("textarea, [role=textbox][contenteditable]")!;
        seen.push(Math.round(field.getBoundingClientRect().bottom));
        if (performance.now() - began < 1600) requestAnimationFrame(look);
      };
      look();
    });
    await act();
    await page.waitForTimeout(1700);
    return page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  };
  const goes = (seen: number[], way: 1 | -1) =>
    seen.every((now, at) => at === 0 || (now - seen[at - 1]) * way >= -1);

  // The first time, to know the size of the keyboard
  const first = await watch(() => box.tap());
  expect(goes(first, -1), first.join(" ")).toBe(true);
  const down = await watch(() => box.blur());
  expect(goes(down, 1), down.join(" ")).toBe(true);

  const again = await watch(() => box.tap());
  expect(goes(again, -1), again.join(" ")).toBe(true);
  // Little by little, and over the keyboard
  expect(new Set(again).size).toBeGreaterThan(5);
  const height = viewport.height - KEYBOARD;
  expect(again.at(-1)).toBeLessThan(height);
  expect(again.at(-1)).toBeGreaterThan(height - 110);
  expect(await page.evaluate(() => document.documentElement.style.transform)).toBe("none");
  // Right over it, and with the top of the page in its place
  expect(await page.evaluate(() => document.querySelector("[data-page]")!.getBoundingClientRect().top)).toBe(0);

  // Only the conversation, without the menu
  const menu = page.getByText("Despesas", { exact: true }).last();
  const shownOf = () =>
    menu.evaluate((one) => {
      let shown = 1;
      for (let at: Element | null = one; at; at = at.parentElement) {
        shown *= Number(getComputedStyle(at).opacity);
      }
      return shown;
    });
  expect(await shownOf()).toBe(0);
  await expect(page.getByRole("tab", { name: "Despesas" })).toHaveCount(0);

  const closed = await watch(() =>
    page.evaluate(() => (window as unknown as { closeKeyboard: () => void }).closeKeyboard())
  );
  expect(goes(closed, 1), closed.join(" ")).toBe(true);
  await page.waitForTimeout(300);
  expect(await shownOf()).toBe(1);
  const third = await watch(() => box.tap());
  expect(goes(third, -1), third.join(" ")).toBe(true);
  expect(new Set(third).size).toBeGreaterThan(5);

  // A keyboard that isn't on the screen doesn't leave a hole
  await box.blur();
  await page.waitForTimeout(900);
  await expect(page.getByRole("tab", { name: "Serviços" })).toBeVisible();
  expect(await shownOf()).toBe(1);
});
}

test("on Chrome of an iPhone, the message isn't a field of a form", async ({
  page,
  office: _,
}, { project }) => {
  test.skip(project.name !== "phone");
  await page.goto("/assistant");
  const box = page.getByRole("textbox", { name: "Digite sua mensagem" });
  await expect(box).toBeVisible();
  // It would get a bar with passwords, cards and addresses
  await expect(page.locator("textarea")).toHaveCount(0);

  const { height } = (await box.boundingBox())!;
  await box.tap();
  await page.keyboard.type("Uma linha");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("e outra");
  expect((await box.boundingBox())!.height).toBeGreaterThan(height + 15);
  expect(await box.innerText()).toBe("Uma linha\ne outra");
  await page.keyboard.press("Enter");
  await expect(page.getByText("o que encontrei.")).toBeVisible();
  await expect(page.getByText("e outra").last()).toBeVisible();
  expect((await box.innerText()).trim()).toBe("");

  await box.fill("x".repeat(4100));
  expect((await box.innerText()).length).toBe(4000);
});
