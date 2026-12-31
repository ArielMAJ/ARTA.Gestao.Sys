import type { Page } from "@playwright/test";
import { type Office, ask, giveFeature, takeFeature } from "../api.js";
import { button, expect, star, test } from "../fixtures.js";

/** The new menu, behind the flag `glass-bar`: over the pages on a phone, and one that
 * can have only the icons on a computer. */

const bar = (page: Page) => page.locator("[data-glass]");
const tabs = (page: Page) => page.getByRole("tablist");
const isWhole = (page: Page) => expect(bar(page)).toHaveAttribute("data-glass", "whole");
const isSmall = (page: Page) => expect(bar(page)).toHaveAttribute("data-glass", "small");

const finger = async (page: Page) => {
  const phone = await page.context().newCDPSession(page);
  const touch = (type: string, x?: number, y?: number) =>
    phone.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: x === undefined ? [] : [{ x, y: y! }],
    });
  return {
    down: (x: number, y: number) => touch("touchStart", x, y),
    move: async (from: number, to: number, y: number) => {
      for (let step = 1; step <= 12; step++) {
        await touch("touchMove", from + ((to - from) * step) / 12, y);
        await page.waitForTimeout(16);
      }
    },
    up: () => touch("touchEnd"),
  };
};

/** The middle of a page of the bar */
const middle = async (page: Page, name: string) => {
  const box = (await page.getByRole("tab", { name, exact: true }).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const manyServices = async (page: Page, { id, forms }: Office) => {
  // Each account has one login, which is now the one of the browser
  const token = await page.evaluate(() => localStorage.getItem("gestao.session"));
  const towing = forms.find(({ name }) => name === "Guincho")!;
  // Today, as the page shows this month
  const date = new Date().toLocaleDateString("sv", { timeZone: "America/Bahia" });
  await Promise.all(
    Array.from({ length: 14 }, (_, day) =>
      ask(
        "POST",
        `/companies/${id}/services`,
        {
          date,
          form_id: towing.id,
          values: { protocol: `Item ${day}.`, exit_fee: "10" },
        },
        token!
      )
    )
  );
};

test.beforeEach(async ({ page, office: _, owner }) => {
  await giveFeature("glass-bar", owner.email);
  await page.goto("/");
  await page.reload();
});

test.describe("on a phone", () => {
  test.beforeEach(({}, { project }) => {
    test.skip(project.name !== "phone");
  });

  test("the assistant is over the pages, and each one opens", async ({ page }) => {
    await isWhole(page);
    await expect(page.getByRole("tab")).toHaveText(["Início", "Serviços", "Despesas", "Menu"]);
    await expect(button(page, "Anotar com o Assistente")).toBeVisible();
    for (const [name, path] of [
      ["Serviços", /services$/],
      ["Despesas", /expenses$/],
      ["Menu", /more$/],
      ["Início", /\/$/],
    ] as const) {
      await page.getByRole("tab", { name, exact: true }).click();
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("tab", { selected: true })).toHaveText(name);
    }
    await button(page, "Anotar com o Assistente").click();
    await expect(page).toHaveURL(/assistant/);
    await expect(page.getByLabel("Digite sua mensagem")).toBeVisible();
    // The message takes its place
    await expect(button(page, "Anotar com o Assistente")).toBeHidden();
    const message = (await page.getByLabel("Digite sua mensagem").boundingBox())!;
    expect(message.y + message.height).toBeLessThan((await tabs(page).boundingBox())!.y);
    await expect(page.locator("[data-track] > *")).toHaveCount(1);
  });

  test("talking begins at once from any page", async ({ page, context }) => {
    await context.grantPermissions(["microphone"]);
    await page.getByRole("tab", { name: "Despesas" }).click();
    await button(page, "Gravar áudio").click();
    await expect(page.getByText(/0:01 \//)).toBeVisible();
    // Over the page, which it knows
    await expect(page).toHaveURL(/expenses$/);
    await button(page, "Enviar").click();
    await expect(page.getByText(/3 registros/)).toBeVisible();
  });

  test("a photo opens the camera, and goes to the conversation", async ({ page }) => {
    const chooser = page.waitForEvent("filechooser");
    await button(page, "Fotografar").click();
    await (await chooser).setFiles("notebook.png");
    await expect(page).toHaveURL(/chat=[0-9a-f-]{36}/);
    await expect(page.getByText(/3 registros/)).toBeVisible();
  });

  test("a finger along the bar takes the pages with it", async ({ page }) => {
    await page.waitForTimeout(500);
    const [home, services, expenses] = [
      await middle(page, "Início"),
      await middle(page, "Serviços"),
      await middle(page, "Despesas"),
    ];
    const hand = await finger(page);
    await hand.down(home.x, home.y);
    await hand.move(home.x, (home.x + services.x) / 2, home.y);
    // Half of each page is seen, before the finger leaves
    const width = page.viewportSize()!.width;
    const places = () =>
      page
        .locator("[data-track] > *")
        .evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().left)));
    const [first, second] = await places();
    expect(Math.abs(first + width / 2)).toBeLessThan(12);
    expect(second - first).toBe(width);
    // On to the third without leaving it, over the second
    await hand.move((home.x + services.x) / 2, expenses.x - 8, home.y);
    await expect(page).toHaveURL(/\/$/);
    await hand.up();
    await expect(page).toHaveURL(/expenses$/);
    await page.waitForTimeout(700);
    expect(await places()).toEqual([0]);
    await expect(page.getByRole("tab", { selected: true })).toHaveText("Despesas");
    // And back over all of them, to where it began
    await hand.down(expenses.x, home.y);
    await hand.move(expenses.x, home.x + 6, home.y);
    await hand.up();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForTimeout(700);
    expect(await places()).toEqual([0]);
  });

  test("after a finger along the bar, the place where it began still answers", async ({ page }) => {
    await page.getByRole("tab", { name: "Serviços" }).tap();
    await expect(page).toHaveURL(/services$/);
    await page.waitForTimeout(700);
    const services = await middle(page, "Serviços");
    const expenses = await middle(page, "Despesas");
    const hand = await finger(page);
    await hand.down(services.x, services.y);
    await hand.move(services.x, expenses.x, services.y);
    await page.waitForTimeout(600);
    await hand.up();
    await expect(page).toHaveURL(/expenses$/);
    await page.waitForTimeout(700);
    await page.getByRole("tab", { name: "Serviços" }).tap();
    await expect(page).toHaveURL(/services$/);
  });

  test("letting go between two goes to the nearest, and stays if it is the same", async ({ page }) => {
    await page.waitForTimeout(500);
    const home = await middle(page, "Início");
    const services = await middle(page, "Serviços");
    const hand = await finger(page);
    await hand.down(home.x, home.y);
    await hand.move(home.x, home.x + (services.x - home.x) * 0.3, home.y);
    await hand.up();
    await page.waitForTimeout(700);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("[data-track] > *")).toHaveCount(1);
    await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();
  });

  test("it gets small going down a page, and comes back going up", async ({ page, office }) => {
    await manyServices(page, office);
    await page.goto("/services");
    await isWhole(page);
    await page.waitForTimeout(500);
    await page.mouse.move(200, 400);
    for (let step = 0; step < 6; step++) {
      await page.mouse.wheel(0, 40);
      await page.waitForTimeout(40);
    }
    await isSmall(page);
    // The page that is open, and the assistant
    await expect(page.getByRole("tab")).toHaveCount(1);
    await expect(button(page, "Assistente")).toBeVisible();
    await page.mouse.wheel(0, -40);
    await isWhole(page);
    await page.mouse.wheel(0, 200);
    await isSmall(page);
    // Pressing it brings the others
    await page.getByRole("tab").click();
    await isWhole(page);
    await expect(page.getByRole("tab")).toHaveCount(4);
  });

  test("the end of a page is never under it", async ({ page, office }) => {
    await manyServices(page, office);
    for (const path of ["/services", "/more", "/account"]) {
      await page.goto(path);
      await expect(tabs(page)).toBeVisible();
      await page.waitForTimeout(600);
      const [content, top] = await page.evaluate(() => {
        const all = [...document.querySelectorAll("[data-page] *")].filter((one) => {
          const { overflowY } = getComputedStyle(one);
          return overflowY === "auto" && one.clientHeight > innerHeight / 2;
        });
        const list = all.at(-1)!;
        list.scrollTop = list.scrollHeight;
        const inside = list.firstElementChild!.firstElementChild!;
        return [
          inside.getBoundingClientRect().bottom,
          document.querySelector("[data-glass]")!.getBoundingClientRect().top,
        ];
      });
      const small = path === "/account" ? 70 : 0;
      expect(content, path).toBeLessThanOrEqual(top + small);
    }
  });

  test("the button of a page is at its top, and stays there", async ({ page, office }) => {
    await manyServices(page, office);
    await page.goto("/services");
    const add = button(page, "Novo serviço");
    await expect(add).toHaveCount(1);
    const { y } = (await add.boundingBox())!;
    expect(y).toBeLessThan(60);
    await expect(page.getByText("14 itens")).toBeVisible();
    await page.waitForTimeout(500);
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 300);
    await isSmall(page);
    expect((await add.boundingBox())!.y).toBe(y);
    await add.click();
    await expect(page).toHaveURL(/services\/new/);
  });

  test("in a page inside of another one it begins small", async ({ page }) => {
    await page.goto("/services/new");
    await isSmall(page);
    const save = button(page, /^Salvar/).first();
    await expect(save).toBeVisible();
    const box = (await save.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual((await tabs(page).boundingBox())!.y);
  });
});

test.describe("on a computer", () => {
  test.beforeEach(({}, { project }) => {
    test.skip(project.name !== "computer");
  });

  test("the menu can have only the icons, and stays so", async ({ page }) => {
    const wide = (await tabs(page).boundingBox())!.width;
    await button(page, "Recolher o menu").click();
    await expect(button(page, "Abrir o menu")).toBeVisible();
    await page.waitForTimeout(400);
    expect((await tabs(page).boundingBox())!.width).toBeLessThan(wide / 3);
    // Its name is said beside it
    const company = page.getByRole("tab", { name: "Minha empresa" });
    const name = page.getByText("Minha empresa", { exact: true });
    await expect(name).toHaveCount(0);
    await company.hover();
    await expect(name).toBeVisible();
    await company.click();
    await expect(page).toHaveURL(/settings/);
    await page.reload();
    await expect(button(page, "Abrir o menu")).toBeVisible();
    await button(page, "Abrir o menu").click();
    await expect(page.getByRole("tab", { name: "Serviços" })).toHaveText("Serviços");
  });

  test("everything of the menu before it is there", async ({ page, owner }) => {
    await giveFeature("plans", owner.email);
    await page.reload();
    const refer = page.getByRole("link", { name: "Indicar empresas" });
    await refer.click();
    await expect(page).toHaveURL(/referrals$/);
    await expect(refer).toHaveAttribute("aria-current", "page");
    for (const name of ["Assistente", "Minha conta", "Sair"]) {
      await expect(button(page, name).first()).toBeVisible();
    }
    await button(page, "Assistente").click();
    await expect(page).toHaveURL(/assistant/);
  });
});

test("turning it off brings the menu of before, as it was", async ({ page, owner }, { project }) => {
  const isPhone = project.name === "phone";
  await expect(isPhone ? bar(page) : button(page, "Recolher o menu")).toBeVisible();
  if (!isPhone) await button(page, "Recolher o menu").click();
  await takeFeature("glass-bar", owner.email);
  await page.reload();
  await expect(star(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(button(page, "Abrir o menu")).toHaveCount(0);
  await page.getByRole("tab", { name: "Serviços" }).click();
  await expect(page).toHaveURL(/services$/);
});
