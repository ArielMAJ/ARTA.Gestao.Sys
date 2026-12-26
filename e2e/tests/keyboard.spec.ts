import { devices } from "@playwright/test";
import { expect, test } from "../fixtures.js";

const { viewport, userAgent, hasTouch, isMobile, deviceScaleFactor } = devices["iPhone 13"];
test.use({ viewport, userAgent, hasTouch, isMobile, deviceScaleFactor });

/** What an iPhone does: it says the new size only when the keyboard finished moving */
const KEYBOARD = 330;
const MOVED_MS = 380;

test("the conversation goes in one movement to the place over the keyboard", async ({
  page,
  office: _,
}, { project }) => {
  test.skip(project.name !== "phone");
  await page.addInitScript(
    ([keyboard, ms]) => {
      const area = window.visualViewport!;
      const full = () => document.documentElement.clientHeight;
      let covered = 0;
      Object.defineProperty(area, "height", { get: () => full() - covered });
      const say = (next: number) =>
        setTimeout(() => {
          covered = next;
          area.dispatchEvent(new Event("resize"));
        }, ms);
      document.addEventListener("focusin", () => say(keyboard));
      document.addEventListener("focusout", () => say(0));
    },
    [KEYBOARD, MOVED_MS]
  );
  await page.goto("/assistant");
  const box = page.getByLabel("Digite sua mensagem");
  await expect(box).toBeVisible();
  await page.waitForTimeout(500);

  /** Where the field is in each frame */
  const watch = async (act: () => Promise<void>) => {
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      const began = performance.now();
      const look = () => {
        const field = document.activeElement?.matches("textarea")
          ? document.activeElement
          : document.querySelector("textarea")!;
        seen.push(Math.round(field.getBoundingClientRect().bottom));
        if (performance.now() - began < 1600) requestAnimationFrame(look);
      };
      look();
    });
    await act();
    await page.waitForTimeout(1700);
    const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    // While it is chosen, it is out of the way for one frame
    return seen.filter((bottom) => bottom > 0);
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
  expect(await page.evaluate(() => [scrollY, document.body.scrollTop])).toEqual([0, 0]);

  // A keyboard that isn't on the screen doesn't leave a hole
  await box.blur();
  await page.waitForTimeout(900);
  await expect(page.getByRole("tab", { name: "Serviços" })).toBeVisible();
});
