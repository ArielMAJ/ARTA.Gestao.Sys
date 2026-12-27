import type { Page } from "@playwright/test";
import { type Account, type Office, ask, newCompany } from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

const NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/** Where the browser is, some months before or after now. */
function month(from: number) {
  const now = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Bahia",
  });
  const at = Number(now.slice(0, 4)) * 12 + Number(now.slice(5, 7)) - 1 + from;
  const [year, index] = [Math.floor(at / 12), at % 12];
  return {
    day: `${year}-${String(index + 1).padStart(2, "0")}-01`,
    name: `${NAMES[index]} de ${year}`,
  };
}

const spend = ({ id, token }: Office, date: string, amount: string) =>
  ask(
    "POST",
    `/companies/${id}/expenses`,
    { category: "fuel", date, amount },
    token
  );

const older = (page: Page) => button(page, "Seis meses anteriores");
const newer = (page: Page) => button(page, "Seis meses seguintes");
const column = (page: Page, from: number) =>
  button(page, new RegExp(`^${month(from).name}: Receitas`));
const details = (page: Page) => page.getByTestId("month-details");

/** Something in this month and in one that is only in the window before. */
async function openWithTwo(page: Page, owner: Account) {
  // Before the browser logs in, as each account has only one login
  const office = await newCompany(owner);
  await spend(office, month(0).day, "850.50");
  // One alone can't be of more than a million
  for (const amount of ["1000000", "1000000", "345678.90"]) {
    await spend(office, month(-7).day, amount);
  }
  await enter(page, owner);
  await expect(column(page, 0)).toHaveAccessibleName(/Despesas R\$\s850,50/);
}

test("older months are seen, and the page stays in its month", async ({
  page,
  owner,
}) => {
  await openWithTwo(page, owner);
  await expect(newer(page)).toBeDisabled();
  await expect(column(page, 0)).toHaveAttribute("aria-pressed", "true");
  await expect(column(page, -5)).toBeVisible();
  await expect(column(page, -6)).toHaveCount(0);

  await older(page).click();
  await expect(column(page, -6)).toBeVisible();
  await expect(column(page, -11)).toBeVisible();
  await expect(column(page, -5)).toHaveCount(0);
  await expect(page.getByTestId("balance")).toHaveText(/850,50/);

  await newer(page).click();
  await expect(column(page, 0)).toBeVisible();
  await expect(newer(page)).toBeDisabled();
});

test("a month that is pressed in the chart is the one of the page", async ({
  page,
  owner,
}) => {
  await openWithTwo(page, owner);
  await older(page).click();
  await column(page, -7).click();
  await expect(page.getByText(month(-7).name).first()).toBeVisible();
  await expect(page.getByTestId("balance")).toHaveText(/2\.345\.678,90/);
  await expect(column(page, -7)).toHaveAttribute("aria-pressed", "true");
  await expect(details(page)).toContainText(month(-7).name);
  await expect(details(page)).toContainText("2.345.678,90");
  // The others are still there
  await expect(column(page, -11)).toBeVisible();
  await expect(column(page, -6)).toBeVisible();
});

test("the chart follows the month that is chosen at the top", async ({
  page,
  owner,
}) => {
  await openWithTwo(page, owner);
  for (let from = -1; from >= -6; from--) {
    await button(page, "Mês anterior").click();
    await expect(column(page, from)).toHaveAttribute("aria-pressed", "true");
  }
  // Nothing happened in these, and it isn't a new company
  for (let times = 0; times < 12; times++) {
    await button(page, "Mês anterior").click();
  }
  await expect(column(page, -18)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Sem movimento neste período.")).toBeVisible();
  await expect(page.getByText("Configuração inicial")).toHaveCount(0);
});

test("quick presses end in the right months, also with slow answers", async ({
  page,
  owner,
}) => {
  await openWithTwo(page, owner);
  const height = async () => (await details(page).boundingBox())!.height;
  const before = await height();
  let wait = 900;
  await page.route("**/overview*", async (route) => {
    // The first ones are the last to arrive
    await new Promise((done) => setTimeout(done, (wait -= 300)));
    await route.continue().catch(() => {});
  });
  await older(page).click();
  // Until they arrive, the ones that were there
  await expect(column(page, 0)).toBeVisible();
  await older(page).click();
  await older(page).click();
  await expect(column(page, -18)).toBeVisible();
  await expect(column(page, -23)).toBeVisible();
  await page.waitForTimeout(800);
  await expect(column(page, -18)).toBeVisible();
  expect(await height()).toBe(before);
});

test("the months stay when the older ones can't be loaded", async ({
  page,
  owner,
}) => {
  await openWithTwo(page, owner);
  await page.route("**/overview*", (route) => route.abort());
  await older(page).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(column(page, 0)).toBeVisible();
  await page.unroute("**/overview*");
  await older(page).click();
  await expect(column(page, -11)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the chart fits in a small phone, also with millions", async ({
  page,
  owner,
}) => {
  await openWithTwo(page, owner);
  await page.setViewportSize({ width: 320, height: 640 });
  await older(page).click();
  await column(page, -7).click();
  await expect(details(page)).toContainText("2.345.678,90");
  const outside = await page
    .getByRole("group", { name: /^\w{3} / })
    .locator("..")
    .locator("..")
    .evaluate((panel) => {
      const { left, right } = panel.getBoundingClientRect();
      return [...panel.querySelectorAll("*")]
        .filter((one) => {
          const box = one.getBoundingClientRect();
          const isCut =
            !one.childElementCount && one.scrollWidth > one.clientWidth + 1;
          return isCut || box.left < left || box.right > right + 1;
        })
        .map((one) => one.getAttribute("aria-label") ?? one.textContent);
    });
  expect(outside).toEqual([]);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1440, height: 830 } });

  test("the chart stays where it is in every month, and the page fits", async ({
    page,
    owner,
  }) => {
    await openWithTwo(page, owner);
    const columns = page.getByTestId("home-columns");
    const place = async () => (await columns.boundingBox())!;
    const first = await place();
    // Down to the end of the window, with only the space around the page
    expect(first.y + first.height).toBeGreaterThan(790);
    expect(first.y + first.height).toBeLessThanOrEqual(830);
    const chart = (await details(page).boundingBox())!;
    await column(page, -1).click();
    await expect(page.getByText("Nenhuma receita neste mês.")).toBeVisible();
    await expect(page.getByText("Nenhuma despesa neste mês.")).toBeVisible();
    expect(await place()).toEqual(first);
    expect(await details(page).boundingBox()).toEqual(chart);
    // The month after one with something says how that one was
    await button(page, "Seis meses anteriores").click();
    await column(page, -6).click();
    await expect(page.getByText(/^Mês anterior \(/)).toBeVisible();
    expect(await place()).toEqual(first);
  });
});
