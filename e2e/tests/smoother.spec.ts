import { expect, test } from "../fixtures.js";

test("the mark of the app is there until there is something to show", async ({
  page,
}) => {
  const mark = page.locator("#opening");
  await page.goto("/", { waitUntil: "commit" });
  await expect(mark).toBeVisible();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect(mark).toBeHidden();
  await expect(page.getByText("ARTA Gestão de Empresas")).toBeVisible();
});
