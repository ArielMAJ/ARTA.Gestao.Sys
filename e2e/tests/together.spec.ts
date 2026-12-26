import { button, expect, test } from "../fixtures.js";

test("photos and a text go together, as one thing to read", async ({
  page,
  office: _,
}) => {
  await page.goto("/capture");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Selecionar fotos").click();
  await (await chooser).setFiles(["notebook.png", "notebook.png"]);
  await page
    .getByPlaceholder("Texto ou mensagem (opcional)")
    .fill("a segunda é de ontem");
  await expect(page.getByText(/analisado em conjunto/)).toBeVisible();
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && /captures$/.test(request.url())) sent++;
  });
  await button(page, "Processar").click();
  await expect(
    page.getByText("Processando 2 arquivos em conjunto")
  ).toBeVisible();
  await expect(page.getByText("3 registros para revisão")).toBeVisible();
  expect(sent).toBe(1);
});
