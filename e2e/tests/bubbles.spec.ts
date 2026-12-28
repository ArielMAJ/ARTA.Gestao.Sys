import { API_URL, newCompany, newPerson } from "../api.js";
import { button, expect, star, test } from "../fixtures.js";
import type { Locator, Page } from "@playwright/test";

const mine = (page: Page) => page.getByRole("group", { name: /^(Você|You), / });
const theirs = (page: Page) => page.getByRole("group", { name: /^(Assistente|Assistant), / });
const box = async (of: Locator) => (await of.boundingBox())!;

const say = async (page: Page, text: string) => {
  await page.getByLabel("Digite sua mensagem").fill(text);
  await button(page, "Enviar").click();
};

test("both sides of a conversation are in bubbles, with the time and the day", async ({ page, office }) => {
  void office;
  await page.goto("/assistant");
  await say(page, "Qual é a receita deste mês?");
  await expect(theirs(page)).toContainText("Aqui está o que encontrei");
  await expect(mine(page)).toContainText(/\d{2}:\d{2}/);
  await expect(theirs(page)).toContainText(/\d{2}:\d{2}/);
  await expect(page.getByText("Hoje", { exact: true }).last()).toBeVisible();
  const [asked, answered] = [await box(mine(page)), await box(theirs(page))];
  expect(asked.x).toBeGreaterThan(answered.x);
  expect(asked.x + asked.width).toBeGreaterThan(answered.x + answered.width);
  // They are the same after opening it again
  await page.reload();
  await expect(mine(page)).toHaveCount(1);
  await expect(theirs(page)).toHaveCount(1);
});

test("the time never covers what was said, also in the smallest phone and in English", async ({ page, office }) => {
  void office;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/assistant");
  // With each length, the last line ends in another place
  for (const words of ["Oi", "Quanto entrou neste mês?", "Quanto entrou neste mês, sem contar?"]) {
    await say(page, words);
    await expect(mine(page).filter({ hasText: words })).toHaveCount(1);
    await expect(button(page, "Enviar")).toHaveCount(0);
  }
  await expect(theirs(page)).toHaveCount(3);
  await page.evaluate(() => localStorage.setItem("gestao.language", "en"));
  await page.reload();
  await expect(mine(page)).toHaveCount(3);
  const covered = await page.getByRole("group").evaluateAll((bubbles) =>
    bubbles.flatMap((bubble) => {
      const texts = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT);
      const lines: DOMRect[] = [];
      let time: DOMRect | undefined;
      while (texts.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        const written = texts.currentNode.textContent!;
        if (/^\d{1,2}:\d{2}/.test(written)) time = range.getBoundingClientRect();
        // The icons are letters of their own font
        else if (/[\p{L}\p{N}]/u.test(written)) lines.push(...range.getClientRects());
      }
      const isOver = lines.some(
        (line) => time && line.right > time.left && line.bottom > time.top + 3 && line.top < time.bottom
      );
      return !time || isOver ? [bubble.textContent] : [];
    })
  );
  expect(covered).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("what didn't arrive has no check", async ({ page, office }) => {
  void office;
  await page.goto("/assistant");
  await page.route("**/chats/*/messages*", (route) => route.abort());
  await say(page, "Quanto entrou?");
  await expect(button(page, "Tentar novamente")).toBeVisible();
  const check = mine(page).getByRole("img", { name: "Enviada" });
  await expect(check).toHaveCount(0);
  await page.unroute("**/chats/*/messages*");
  await button(page, "Tentar novamente").click();
  await expect(theirs(page)).toHaveCount(1);
  await expect(check).toBeVisible();
});

const CODE = `<img src=x onerror="window.wasRun=1"><script>window.wasRun=2</script><svg onload=window.wasRun=3>`;

test("code in a conversation is only text, also when the AI repeats it", async ({ page, office }) => {
  void office;
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!/^(https?:\/\/localhost|data:|blob:)/.test(request.url())) outside.push(request.url());
  });
  await page.goto("/assistant");
  await say(page, CODE);
  await expect(mine(page)).toContainText(CODE);
  await expect(theirs(page)).toContainText(CODE);
  await page.reload();
  await expect(theirs(page)).toContainText(CODE);
  await page.goto("/services");
  await star(page).click();
  await page.goto(`/assistant?chat=${encodeURIComponent(CODE)}`);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as { wasRun?: number }).wasRun)).toBeUndefined();
  expect(outside).toEqual([]);
});

test("a file that isn't a photo, and the conversation of someone else, are refused", async () => {
  // Without the browser, whose login would end this one
  const office = await newCompany(newPerson("Joana Dona"));
  const send = async ({ token, id }: typeof office, chat: string, file?: string) => {
    const form = new FormData();
    form.append("text", "Quanto entrou?");
    if (file) form.append("files", new Blob([file], { type: "image/png" }), "foto.png");
    const response = await fetch(`${API_URL}/companies/${id}/chats/${chat}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    await response.text();
    return response.status;
  };
  for (const file of ["<html><script>1</script>", '<svg onload="1"/>', "PK\u0003\u0004", "%PDF-1.7"]) {
    expect(await send(office, crypto.randomUUID(), file)).toBe(415);
  }
  const chat = crypto.randomUUID();
  expect(await send(office, chat)).toBe(200);
  const read = async ({ token, id }: typeof office) =>
    fetch(`${API_URL}/companies/${id}/chats/${chat}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  const other = await newCompany(newPerson("Vitor Vizinho"), "Outra");
  expect((await read(other)).status).toBe(404);
  expect((await read({ ...other, id: office.id })).status).toBe(404);
  await send(other, chat);
  expect((await (await read(office)).json()).messages).toHaveLength(2);
});
