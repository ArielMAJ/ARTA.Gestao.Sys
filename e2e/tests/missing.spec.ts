import { button, expect, test } from "../fixtures.js";

const PHONE = { width: 390, height: 664 };

test("saving says which fields are missing, and goes to the first", async ({
  page,
  office,
}) => {
  await page.setViewportSize(PHONE);
  const form = office.forms.find(({ name }) => name === "Guincho")!;
  await page.goto(`/services/new?form=${form.id}`);
  await page.getByLabel("Observações").scrollIntoViewIfNeeded();
  await button(page, "Salvar").last().click();

  await expect(
    page.getByText("Campos pendentes: Pagador ou Cliente, Valor da saída.")
  ).toBeVisible();
  const first = page.getByText("Selecione o pagador ou preencha “Cliente”.");
  await expect(first).toBeInViewport();

  // Only what is still missing stays there
  await page.getByLabel("Cliente", { exact: true }).fill("Dona Rita");
  await expect(page.getByText("Campo pendente: Valor da saída.")).toBeVisible();
  await expect(first).toBeHidden();
});

test("the keyboard doesn't cover what is being written", async ({
  page,
  office,
}) => {
  await page.setViewportSize(PHONE);
  const form = office.forms.find(({ name }) => name === "Guincho")!;
  await page.goto(`/services/new?form=${form.id}`);
  const notes = page.getByLabel("Observações");
  await notes.click();
  // What a keyboard does on a phone: only the part that is seen gets smaller
  await page.evaluate(() => {
    const area = window.visualViewport!;
    Object.defineProperty(area, "height", { get: () => 340 });
    area.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(async () => {
      const box = await notes.boundingBox();
      const save = await button(page, "Salvar").last().boundingBox();
      return box!.y >= 0 && box!.y + box!.height <= save!.y;
    })
    .toBe(true);
  const save = await button(page, "Salvar").last().boundingBox();
  expect(save!.y + save!.height).toBeLessThanOrEqual(340);
});
