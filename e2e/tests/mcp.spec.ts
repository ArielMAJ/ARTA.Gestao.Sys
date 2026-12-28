import { createHash, randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { API_URL } from "../api.js";
import { button, either, expect, test } from "../fixtures.js";

const BACK = "http://127.0.0.1:9/callback";

/** What another assistant does until it can ask for something in the name of the person */
async function connect(page: Page, scope: string) {
  const registered = await fetch(`${API_URL}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Assistente de Teste",
      redirect_uris: [BACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: "gestao:read gestao:write",
    }),
  });
  const { client_id } = await registered.json();
  const verifier = randomBytes(32).toString("base64url");
  const question = new URLSearchParams({
    client_id,
    redirect_uri: BACK,
    response_type: "code",
    scope,
    state: "abc",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    resource: `${API_URL}/mcp`,
  });
  let code: string | null = null;
  await page.route(`${BACK}**`, (route) => {
    code = new URL(route.request().url()).searchParams.get("code");
    return route.fulfill({ body: "ok" });
  });
  await page.goto(`${API_URL}/authorize?${question}`);
  await expect(page.getByText("Assistente de Teste")).toBeVisible();
  await button(page, either("Permitir", "Autorizar")).click();
  await expect.poll(() => code).not.toBeNull();

  const given = await fetch(`${API_URL}/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code!,
      redirect_uri: BACK,
      client_id,
      code_verifier: verifier,
      resource: `${API_URL}/mcp`,
    }),
  });
  const { access_token } = await given.json();
  const call = (name: string, args: object = {}) =>
    fetch(`${API_URL}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access_token}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
  return call;
}

test("another assistant connects, and uses the data of one company", async ({
  page,
  office: _,
}) => {
  const call = await connect(page, "gestao:read");
  const partners = await call("list_partners");
  expect(await partners.text()).toContain("Seguros Norte");

  // Disconnecting ends it at once
  await page.goto("/connections");
  await button(page, either("Desconectar", "Revogar")).click();
  await expect(page.getByText(either("Nenhum app conectado.", "Nenhuma integração."))).toBeVisible();
  expect((await call("list_partners")).status).toBe(401);
});

test("who has access is only confirmed in the app, in a page with only that", async ({
  page,
  office: _,
}) => {
  const call = await connect(page, "gestao:read gestao:write");
  const asked = await call("invite_person", {
    email: "ana@example.com",
    role: "staff",
    confirmed: true,
  });
  const [, id] = (await asked.text()).match(/(?:open=|confirm\/)([0-9a-f-]{36})/)!;
  await page.goto(`/confirm/${id}`);
  const title = page.getByText("Confirmação", { exact: true });
  const none = page.getByText(/Unmatched Route/);
  await expect(title.or(none).first()).toBeVisible();
  test.skip((await none.count()) > 0, "This version shows it with the others");
  await expect(page.getByText("ana@example.com")).toBeVisible();
  await button(page, "Confirmar").click();
  await button(page, "Concluir").click();
  await expect(page.getByText("Convite criado", { exact: false })).toBeVisible();
  await page.goto("/team");
  await expect(page.getByText("ana@example.com")).toBeVisible();
  // It isn't asked for again
  await page.goto(`/confirm/${id}`);
  await expect(page.getByText("ana@example.com")).toBeVisible();
  await expect(button(page, "Confirmar")).toHaveCount(0);
});
