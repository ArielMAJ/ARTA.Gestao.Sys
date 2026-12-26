import { button, either, expect, test } from "../fixtures.js";

const PAGES = [
  "/", "/services", "/services/new", "/expenses", "/capture", "/assistant",
  "/partners", "/partners/new", "/team", "/settings", "/settings/company",
  "/settings/forms", "/settings/forms/new", "/settings/categories",
  "/settings/vocabulary", "/connections", "/history", "/usage", "/account",
  "/new-company", "/more",
];

test("nothing goes out of a small phone", async ({ page, office: _ }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForTimeout(500);
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll("button, [role], input, textarea, img")]
        .filter((one) => {
          const { right, width } = one.getBoundingClientRect();
          if (!width || right <= innerWidth + 1) return false;
          // What scrolls sideways can be longer
          for (let at = one.parentElement; at; at = at.parentElement) {
            const canScroll = getComputedStyle(at).overflowX === "auto";
            if (canScroll && at.getBoundingClientRect().right <= innerWidth) {
              return at.scrollWidth <= at.clientWidth;
            }
          }
          return true;
        })
        .map((one) => one.getAttribute("aria-label") ?? one.textContent)
    );
    expect(outside, path).toEqual([]);
  }
});

const TITLES: [string, string | RegExp][] = [
  ["en-US", either("Welcome back", "Welcome")],
  ["pt-BR", either("Bem-vindo de volta", "Bem-vindo")],
  ["es-AR", either("Te damos la bienvenida", "Bienvenido")],
];
for (const [locale, title] of TITLES) {
  test.describe(locale, () => {
    test.use({ locale });
    test("the language is the one of the device", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByText(title)).toBeVisible();
    });
  });
}

test("a chosen language and a chosen mode stay", async ({ page }) => {
  await page.goto("/login");
  await button(page, "Idioma e aparência").click();
  await button(page, /^Idioma: /).click();
  await button(page, "Español").click();
  await expect(page.getByText(either("Te damos la bienvenida", "Bienvenido"))).toBeVisible();
  await button(page, "Cerrar").last().click();
  await page.getByRole("switch", { name: "Modo oscuro" }).click();
  await page.reload();
  await expect(page.getByText(either("Te damos la bienvenida", "Bienvenido"))).toBeVisible();
  await expect(page.getByRole("switch", { name: "Modo oscuro" })).toBeChecked();
});

test.describe("In the dark", () => {
  test.use({ colorScheme: "dark" });
  test("the page is never white, not even before the app", async ({ page }) => {
    await page.route("**/*.js", (route) => route.abort());
    await page.goto("/login");
    const color = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor
    );
    expect(color).not.toBe("rgb(255, 255, 255)");
    expect(color).not.toBe("rgba(0, 0, 0, 0)");
  });
});

test("says what the system is and who made it", async ({ page }) => {
  await page.goto("/login");
  await page.getByText("Sobre este sistema").click();
  await expect(page.getByText("Ariel Menezes")).toBeVisible();
});

test("the home page loads with the shape of what is coming", async ({
  page,
  office: _,
}) => {
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/overview*", async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto("/");
  const shape = page.getByLabel("Carregando…");
  await expect(shape).toBeVisible();
  // Lines where there will be text, and not only boxes
  expect(await shape.locator("[aria-hidden=true]").count()).toBeGreaterThan(12);
  const { y } = (await shape.boundingBox())!;
  answer();
  const balance = page.getByTestId("balance");
  await expect(balance).toBeVisible();
  await expect(shape).toHaveCount(0);
  // The number is inside of the first box, which didn't move
  const after = (await balance.boundingBox())!.y - y;
  expect(after).toBeGreaterThan(20);
  expect(after).toBeLessThan(60);
});

test("the home page has the same size while it loads", async ({
  page,
  office: _,
}) => {
  // The first time that it opens is what it remembers
  await expect(page.getByTestId("balance")).toBeVisible();
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/overview*", async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto("/");
  const shape = page.getByLabel("Carregando…");
  await expect(shape).toBeVisible();
  const { y, height } = (await shape.boundingBox())!;
  answer();
  await expect(shape).toHaveCount(0);
  const last = (await button(page, /Convidar a equipe/).boundingBox())!;
  // A text can take one more line than what was drawn
  expect(Math.abs(last.y + last.height - (y + height))).toBeLessThan(60);
});
