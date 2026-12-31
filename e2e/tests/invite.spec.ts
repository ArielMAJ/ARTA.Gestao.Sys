/** Bringing someone to the company, one press from any page. */
import { ask, newPerson, register } from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

const INVITE = "Convidar pessoas";

test("someone is invited from the menu, without leaving the page", async ({
  page,
  office: _,
}, { project }) => {
  const isPhone = project.name === "phone";
  const path = isPhone ? "/more" : "/services";
  await page.goto(path);
  const line = button(page, INVITE);
  await expect(line).toBeVisible();
  if (isPhone) {
    await expect(page.getByText("Para a equipe de Guincho Boa Viagem")).toBeVisible();
    // Before everything else of the menu
    const next = (await button(page, "Equipe").boundingBox())!;
    expect((await line.boundingBox())!.y).toBeLessThan(next.y);
  }
  await line.click();
  const { email } = newPerson();
  await page.getByLabel("E-mail").fill(email);
  await button(page, "Convidar").last().click();
  await expect(page.getByLabel("Link do convite")).toHaveValue(/invite#token=/);
  await button(page, "Fechar").last().click();
  await expect(page.getByLabel("Link do convite")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${path}$`));

  await page.goto("/team");
  await expect(page.getByText(email)).toBeVisible();
});

test("who can't invite doesn't have it", async ({ page, office: _, browser }, info) => {
  const staff = newPerson("Keila Ajuda");
  await page.goto("/team?invite=yes");
  await page.getByLabel("E-mail").fill(staff.email);
  await button(page, "Convidar").last().click();
  const invited = page.getByLabel("Link do convite");
  await expect(invited).toHaveValue(/token=/);
  const token = (await invited.inputValue()).split("token=")[1];
  await ask("POST", "/invitations/accept", { token }, await register(staff));

  const other = await (await browser.newContext(info.project.use)).newPage();
  await enter(other, staff);
  if (info.project.name === "phone") await other.goto("/more");
  await expect(button(other, "Sair")).toBeVisible();
  await expect(button(other, INVITE)).toHaveCount(0);
  await other.context().close();
});
