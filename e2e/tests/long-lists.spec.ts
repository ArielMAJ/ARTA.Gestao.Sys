import type { Page } from "@playwright/test";
import { type Office, ask } from "../api.js";
import { button, expect, test } from "../fixtures.js";

const MANY = 170;
const pad = (value: number) => String(value).padStart(2, "0");
/** Ten in each day, from the newest. The number says the order of all of them */
const nameOf = (number: number) => `Item ${String(number).padStart(3, "0")}.`;

async function fill(
  page: Page,
  { id, forms }: Office,
  kind: "expenses" | "services",
  many: number
) {
  // Each account has one login, which is now the one of the browser
  const token = await page.evaluate(() =>
    localStorage.getItem("gestao.session")
  );
  const towing = forms.find(({ name }) => name === "Guincho")!;
  const add = (number: number) => {
    const date = `2025-12-${pad(28 - Math.floor(number / 10))}`;
    const own =
      kind === "expenses"
        ? {
            category: "fuel",
            amount: "10",
            description: nameOf(number),
            paid: false,
          }
        : {
            form_id: towing.id,
            values: { protocol: nameOf(number), exit_fee: "10" },
          };
    return ask("POST", `/companies/${id}/${kind}`, { date, ...own }, token!);
  };
  // The first one of each day is the last one that was written
  for (let one = 9; one >= 0; one--) {
    const days = Array.from({ length: many / 10 }, (_, day) => day * 10 + one);
    await Promise.all(days.map(add));
  }
}

const listed = (page: Page) => page.getByText(/^.*Item \d{3}\.$/);

/** Goes down as with a finger, and tells what was seen on the way. */
async function goDown(page: Page, until: string) {
  return page.evaluate(async (last) => {
    const list = [...document.querySelectorAll("*")].find(
      (one) =>
        /auto|scroll/.test(getComputedStyle(one).overflowY) &&
        one.scrollHeight > one.clientHeight + 500
    )!;
    const seen: string[] = [];
    let waited = 0;
    let most = 0;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const isInSight = (one: Element) => {
      const { top, bottom } = one.getBoundingClientRect();
      return bottom > 0 && top < innerHeight;
    };
    const began = performance.now();
    while (performance.now() - began < 40_000) {
      // About three screens in each second
      list.scrollTop += innerHeight / 20;
      await frame();
      const texts = document.evaluate(
        "//*[text()[contains(., 'Item ')]]",
        document,
        null,
        XPathResult.ORDERED_NODE_SNAPSHOT_TYPE
      );
      most = Math.max(most, texts.snapshotLength);
      for (let at = 0; at < texts.snapshotLength; at++) {
        const one = texts.snapshotItem(at) as Element;
        const name = /Item \d{3}\./.exec(one.textContent!)![0];
        if (isInSight(one) && !seen.includes(name)) seen.push(name);
      }
      const loading = document.querySelectorAll('[aria-label="Carregando…"]');
      if ([...loading].some(isInSight)) waited++;
      if (seen.includes(last)) break;
    }
    return { seen, waited, most };
  }, until);
}

test("a long list goes on by itself, before anyone gets to its end", async ({
  page,
  office,
}) => {
  await fill(page, office, "expenses", MANY);
  // As far as a phone usually is from the API
  let asked = 0;
  await page.route(/companies\/.*\/expenses\?/, async (route) => {
    asked++;
    await new Promise((done) => setTimeout(done, 250));
    await route.continue();
  });
  await page.goto("/expenses?paid=no");
  await expect(page.getByText(`${MANY} despesas:`)).toBeVisible();
  // The whole amount, and not only of what is here
  await expect(page.getByText(/1\.700,00/)).toBeVisible();
  await expect(button(page, "Carregar mais")).toHaveCount(0);

  const { seen, waited, most } = await goDown(page, nameOf(MANY - 1));
  // The first page, and the two others
  expect(asked).toBe(3);
  expect(seen).toEqual(Array.from({ length: MANY }, (_, at) => nameOf(at)));
  expect(waited, "frames with something still loading").toBe(0);
  // What is far from the screen isn't drawn
  expect(most).toBeLessThan(MANY);
  await expect(page.getByLabel("Carregando…")).toHaveCount(0);
});

test("who opens something of a long list comes back to the same place", async ({
  page,
  office,
}) => {
  await fill(page, office, "services", 120);
  await page.goto("/services");
  await page.getByRole("switch", { name: "Filtrar por mês" }).click();
  const found = page.waitForResponse(/services\?.*search=item/);
  await page.getByPlaceholder("Pesquisar serviços").fill("item");
  // Until then, the list is still the one of before
  await found;
  await expect(listed(page).first()).toBeVisible();
  await goDown(page, nameOf(95));
  const one = listed(page).filter({ hasText: nameOf(92) });
  await expect(one).toBeInViewport();
  const before = (await one.boundingBox())!.y;
  await one.click();
  await expect(page).toHaveURL(/services\/[0-9a-f-]{36}/);
  await button(page, "Voltar").click();
  await expect(page).toHaveURL(/services$/);
  await expect(one).toBeInViewport();
  expect(Math.abs((await one.boundingBox())!.y - before)).toBeLessThan(3);
  // And with what was chosen
  await expect(page.getByPlaceholder("Pesquisar serviços")).toHaveValue("item");

  // Coming by the menu is another visit
  await page.getByRole("tab", { name: "Início" }).click();
  // On a phone, it is still there while the other one comes in
  await expect(page.getByPlaceholder("Pesquisar serviços")).toHaveCount(0);
  await page.getByRole("tab", { name: "Serviços" }).click();
  await expect(page.getByPlaceholder("Pesquisar serviços")).toHaveValue("");
});

test("when the next part doesn't come, there is how to try again", async ({
  page,
  office,
}) => {
  await fill(page, office, "expenses", 80);
  let isBroken = true;
  await page.route(/\/expenses\?.*after=/, (route) =>
    isBroken
      ? route.fulfill({ status: 500, body: "{}" })
      : route.continue()
  );
  await page.goto("/expenses?paid=no");
  const again = button(page, "Tentar novamente");
  await expect(listed(page).first()).toBeVisible();
  await goDown(page, nameOf(49));
  await expect(again).toBeVisible({ timeout: 20_000 });
  isBroken = false;
  await again.click();
  await expect(again).toHaveCount(0);
  await goDown(page, nameOf(79));
  await expect(listed(page).last()).toContainText(nameOf(79));
});
