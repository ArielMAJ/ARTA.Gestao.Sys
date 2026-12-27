import { button, expect, openAdd, test } from "../fixtures.js";

test("a photo is sent, and the page of what is read has only that", async ({
  page,
  office: _,
}) => {
  await page.goto("/");
  // With the star, it is in a conversation: assistant.spec.ts
  test.skip(await openAdd(page), "There is no page of what is read");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Foto").click();
  await (await chooser).setFiles("notebook.png");
  await expect(page.getByText("Enviando foto…")).toBeVisible();
  await expect(page).toHaveURL(/capture/);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  const text = page.getByPlaceholder("Texto ou mensagem (opcional)");
  await expect(text).toBeHidden();
  await button(page, "Novo envio").click();
  await expect(text).toBeVisible();
});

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
