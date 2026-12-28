import { button, expect, tell, test } from "../fixtures.js";

test("photos and a text go together, as one thing to read", async ({
  page,
  office: _,
}) => {
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && /messages$/.test(request.url())) sent++;
  });
  await tell(page, "a segunda é de ontem", 2);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  await expect(page.getByText("2 arquivos")).toBeVisible();
  expect(sent).toBe(1);
});

test("what was read is corrected by answering it", async ({
  page,
  office: _,
}) => {
  await tell(page, "a página de hoje", 1);
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  await page.getByLabel("Digite sua mensagem").fill("foram 80 km");
  await button(page, "Enviar").click();
  // The new one takes the place of the other, which can't be saved anymore
  await expect(page.getByText("1 registro para revisão")).toBeVisible();
  await expect(page.getByText("2 registros para revisão")).toBeVisible();
  await expect(page.getByText("Descartado", { exact: true })).toHaveCount(1);
  await button(page, "Salvar").last().click();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
  await page.goto("/services");
  await page.getByText("ABC1D23").first().click();
  await expect(page.getByText("R$ 340,00").first()).toBeVisible();
});
