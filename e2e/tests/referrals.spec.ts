/** Bringing other companies, one press from the menu. */
import type { Page } from "@playwright/test";
import { ask, giveFeature, newPerson, register, takeFeature } from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

const REFER = "Indicar empresas";
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });

test("referrals are in the menu, and lead to the link that is sent", async ({
  page,
  office: _,
  owner,
}, { project }) => {
  const isPhone = project.name === "phone";
  await giveFeature("plans", owner.email);
  await page.goto(isPhone ? "/more" : "/services");
  await page.reload();
  const line = link(page, REFER);
  await expect(line).toBeVisible();
  if (isPhone) {
    // Before everything else of the menu
    const next = (await button(page, "Equipe").boundingBox())!;
    expect((await line.boundingBox())!.y).toBeLessThan(next.y);
  }
  // Inviting to the team is only in the team
  await expect(button(page, "Convidar pessoas")).toHaveCount(0);
  await line.click();
  await expect(page).toHaveURL(/referrals$/);
  await expect(page.getByText(/\/i\/[A-Z0-9-]+$/)).toBeVisible();
  if (isPhone) {
    await button(page, "Voltar").click();
    await expect(page).toHaveURL(/more$/);
  } else {
    await expect(link(page, REFER)).toHaveAttribute("aria-current", "page");
  }

  await takeFeature("plans", owner.email);
  await page.goto(isPhone ? "/more" : "/services");
  await page.reload();
  await expect(button(page, "Sair")).toBeVisible();
  await expect(link(page, REFER)).toHaveCount(0);
});

test("who doesn't pay for the company doesn't have it", async ({ page, office: _, browser }, info) => {
  const staff = newPerson("Keila Ajuda");
  await page.goto("/team");
  await button(page, "Convidar").click();
  await page.getByLabel("E-mail").fill(staff.email);
  await button(page, "Convidar").last().click();
  const invited = page.getByLabel("Link do convite");
  await expect(invited).toHaveValue(/token=/);
  const token = (await invited.inputValue()).split("token=")[1];
  await ask("POST", "/invitations/accept", { token }, await register(staff));
  await giveFeature("plans", staff.email);

  const other = await (await browser.newContext(info.project.use)).newPage();
  await enter(other, staff);
  if (info.project.name === "phone") await other.goto("/more");
  await expect(button(other, "Sair")).toBeVisible();
  await expect(link(other, REFER)).toHaveCount(0);
  await other.context().close();
});
