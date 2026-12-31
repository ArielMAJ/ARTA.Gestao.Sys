/** The app on the home screen of a phone: its icon, the whole screen, and how to put it there. */
import type { Page } from "@playwright/test";
import { button, expect, test } from "../fixtures.js";

const INSTALL = "Instalar no celular";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";

/** What a Chrome of an Android gives when the app can be installed */
const canInstall = (page: Page) =>
  page.evaluate(() => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => {
        document.documentElement.dataset.asked = "yes";
        return { outcome: "accepted" };
      },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

const openedFromHome = (page: Page) =>
  page.addInitScript(() => {
    const ask = window.matchMedia.bind(window);
    window.matchMedia = (what) =>
      ask(what.includes("display-mode: standalone") ? "all" : what);
  });

/** The camera and the bar of gestures of an iPhone 16 */
const TOP = 59;
const BOTTOM = 34;
const withEdges = async (page: Page) => {
  const phone = await page.context().newCDPSession(page);
  await phone.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: TOP, bottom: BOTTOM, left: 0, right: 0 },
  });
};

test("the icons and the name are there, in the sizes that phones ask for", async ({ page }) => {
  await page.goto("/login");
  const address = await page.locator("link[rel=manifest]").getAttribute("href");
  const answer = await page.request.get(address!);
  expect(answer.headers()["content-type"]).toContain("json");
  const manifest = await answer.json();
  expect(manifest).toMatchObject({ short_name: "Gestão", display: "standalone" });
  // The browser agrees that it is one, with nothing wrong
  const browser = await page.context().newCDPSession(page);
  const { errors } = await browser.send("Page.getAppManifest");
  expect(errors).toEqual([]);

  const apple = await page
    .locator("link[rel=apple-touch-icon]")
    .evaluateAll((all) =>
      all.map((one) => ({ src: one.getAttribute("href")!, sizes: one.getAttribute("sizes")! }))
    );
  expect(apple.length).toBeGreaterThan(0);
  for (const { src, sizes } of [...manifest.icons, ...apple]) {
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, src);
    expect([src, size]).toEqual([src, sizes]);
  }
});

test("the menu of an Android offers it until it is installed", async ({
  page,
  office: _,
}, { project }) => {
  test.skip(project.name !== "phone");
  await page.goto("/more");
  await expect(button(page, "Sair")).toBeVisible();
  await expect(button(page, INSTALL)).toHaveCount(0);
  expect(await canInstall(page)).toBe(true);
  await button(page, INSTALL).click();
  await expect(page.locator("html[data-asked=yes]")).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(button(page, INSTALL)).toHaveCount(0);
});

test("opened from the home screen it isn't offered, and the bar has the color of the page", async ({
  page,
  office: _,
}, { project }) => {
  test.skip(project.name !== "phone");
  await openedFromHome(page);
  await page.goto("/more");
  await expect(button(page, "Sair")).toBeVisible();
  await canInstall(page);
  await expect(button(page, INSTALL)).toHaveCount(0);
  const bar = page.locator("meta[name=theme-color]");
  await expect(bar).toHaveAttribute("content", /^#eff2f5$/i);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(bar).toHaveAttribute("content", /^#10151b$/i);
});

test("it goes on from the picture that the phone shows while it opens", async ({
  page,
}, { project }) => {
  test.skip(project.name !== "phone");
  await openedFromHome(page);
  // Until the app itself arrives, there is only the first moment
  let arrive = () => {};
  const arrived = new Promise<void>((done) => (arrive = done));
  await page.route(/\.js(\?|$)/, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  const bar = page.locator("meta[name=theme-color]");
  await expect(page.locator("#opening")).toBeVisible();
  await expect(bar).toHaveAttribute("content", "#10243f");
  // While it is there, the app doesn't change the color of the bar
  await page.evaluate(() => {
    const seen = ((window as any).seen = [] as string[]);
    const look = () => {
      const isOpening = !document.querySelector("#opening")!.classList.contains("gone");
      const color = document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content;
      if (isOpening) seen.push(color);
    };
    new MutationObserver(look).observe(document.documentElement, {
      attributes: true, subtree: true, attributeFilter: ["content", "class"],
    });
    look();
  });
  arrive();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect(page.locator("#opening")).toBeHidden();
  expect(new Set(await page.evaluate(() => (window as any).seen))).toEqual(new Set(["#10243f"]));
});

test("on a computer it isn't in the menu", async ({ page, office: _ }, { project }) => {
  test.skip(project.name !== "computer");
  await canInstall(page);
  await expect(button(page, "Minha conta")).toBeVisible();
  await expect(button(page, INSTALL)).toHaveCount(0);
});

test("nothing is under the camera or the bar of gestures", async ({ page, office: _ }, { project }) => {
  test.skip(project.name !== "phone");
  await withEdges(page);
  const { height } = page.viewportSize()!;
  for (const path of ["/", "/services", "/more", "/account", "/assistant"]) {
    await page.goto(path);
    const menu = page.getByRole("tab", { name: "Menu" });
    await expect(menu).toBeVisible();
    // It is only said to the page after it opens
    await expect
      .poll(async () => {
        const { y, height: tall } = (await menu.boundingBox())!;
        return y + tall;
      }, path)
      .toBeLessThanOrEqual(height - BOTTOM);
    const highest = await page.evaluate(() =>
      Math.min(
        ...[...document.querySelectorAll("[role=button], [role=heading], button, a")]
          .map((one) => one.getBoundingClientRect())
          .filter((box) => box.width && box.height && box.bottom > 0 && box.right > 0 && box.left < innerWidth)
          .map((box) => box.top)
      )
    );
    expect(highest, path).toBeGreaterThanOrEqual(TOP);
  }
  await page.goto("/more");
  await button(page, "Convidar pessoas").click();
  const save = button(page, "Convidar").last();
  await expect(save).toBeVisible();
  await expect
    .poll(async () => {
      const { y, height: tall } = (await save.boundingBox())!;
      return y + tall;
    })
    .toBeLessThanOrEqual(height - BOTTOM);
});

test.describe("On an iPhone", () => {
  test.use({ userAgent: IPHONE });

  test("the menu shows where to press", async ({ page, office: _ }, { project }) => {
    test.skip(project.name !== "phone");
    await page.goto("/more");
    await button(page, INSTALL).click();
    await expect(page.getByRole("heading", { name: "Instalar no iPhone" })).toBeVisible();
    for (const step of ["Compartilhar", "Adicionar à Tela de Início", "Toque em Adicionar"]) {
      await expect(page.getByText(step)).toBeVisible();
    }
    await button(page, "Fechar").last().click();
    await expect(page.getByText("Adicionar à Tela de Início")).toHaveCount(0);
  });
});
