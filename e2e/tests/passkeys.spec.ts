import type { Page } from "@playwright/test";
import { type Account, ask, giveFeature, logIn, newCompany, newPerson, takeFeature } from "../api.js";
import { button, enter, expect, test } from "../fixtures.js";

/** Logging in with a face or a finger, behind the flag `passkeys`. The finger is one that
 * Chrome pretends to have, and everything else is as in the real one. */
const FLAG = "passkeys";

const words = (project: string) =>
  project === "phone"
    ? { logIn: "Entrar com rosto ou digital", confirm: "Confirmar com rosto ou digital" }
    : {
        logIn: "Entrar com celular, rosto ou digital",
        confirm: "Confirmar com celular, rosto ou digital",
      };
const OFFER = "Entrar com rosto ou digital da próxima vez?";
const ACTIVATE = "Ativar rosto ou digital";

/** A finger that is always right, until told otherwise */
async function finger(page: Page) {
  const device = await page.context().newCDPSession(page);
  await device.send("WebAuthn.enable");
  const { authenticatorId } = await device.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    isRight: (isUserVerified: boolean) =>
      device.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified }),
    keys: async () =>
      (await device.send("WebAuthn.getCredentials", { authenticatorId })).credentials,
  };
}

const offer = (page: Page) => page.getByRole("heading", { name: OFFER });

async function activate(page: Page) {
  await expect(offer(page)).toBeVisible();
  await button(page, ACTIVATE).click();
  await expect(page.getByText("Ativado. Na próxima vez, entre sem senha.")).toBeVisible();
  await expect(offer(page)).toBeHidden();
}

async function logOut(page: Page) {
  await page.goto("/account");
  // On a computer it is also in the menu
  await button(page, "Sair").last().click();
  await expect(page).toHaveURL(/login/);
}

/** With a company, the flag, and a finger, right after logging in with the password */
async function begin(page: Page, owner: Account) {
  const { id } = await newCompany(owner);
  await giveFeature(FLAG, owner.email);
  const its = await finger(page);
  await enter(page, owner);
  return { id, ...its };
}

test("without the flag, everything is as it was", async ({ page, office: _, owner }, info) => {
  await page.goto("/account");
  await expect(page.getByText(owner.email).first()).toBeVisible();
  // It is still by email, and this person doesn't have the emails either
  await expect(button(page, "Alterar senha")).toHaveCount(0);
  await expect(page.getByText(/rosto ou digital/)).toHaveCount(0);
  await page.goto("/passkeys");
  await expect(page).toHaveURL(/account/);
  await logOut(page);
  await expect(button(page, words(info.project.name).logIn)).toHaveCount(0);
});

test("offers it once, and the next login has no password", async ({ page, owner }, info) => {
  const { logIn: withKey } = words(info.project.name);
  const { keys } = await begin(page, owner);
  await activate(page);
  expect(await keys()).toHaveLength(1);

  await page.goto("/account");
  await expect(page.getByText("1 aparelho", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^Ver: / }).click();
  await expect(page.getByText(/^Em uso agora, criado hoje/)).toBeVisible();

  await logOut(page);
  await button(page, withKey).click();
  await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();
  await expect(page).not.toHaveURL(/login/);
  await expect(offer(page)).toHaveCount(0);

  // Not even after the password again
  await logOut(page);
  await enter(page, owner);
  await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();
  await page.waitForTimeout(1_000);
  await expect(offer(page)).toHaveCount(0);
});

test("saying not now isn't asked again, and it can be turned on later", async ({ page, owner }) => {
  await begin(page, owner);
  await expect(offer(page)).toBeVisible();
  await button(page, "Agora não").click();
  await logOut(page);
  await enter(page, owner);
  await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();
  await page.waitForTimeout(1_000);
  await expect(offer(page)).toHaveCount(0);

  await page.goto("/passkeys");
  await button(page, ACTIVATE).click();
  await expect(page.getByText(/^Em uso agora/)).toBeVisible();
  // The same device twice
  await button(page, "Ativar em outro aparelho").click();
  await expect(page.getByText("Este acesso já está ativado neste aparelho.")).toBeVisible();
});

test("a removed device, or a wrong finger, doesn't log in", async ({ page, owner }, info) => {
  const { logIn: withKey } = words(info.project.name);
  const { isRight } = await begin(page, owner);
  await activate(page);
  await logOut(page);
  await isRight(false);
  await button(page, withKey).click();
  await expect(page.getByText(/^O login não foi concluído/)).toBeVisible();
  await isRight(true);
  await button(page, withKey).click();
  await expect(page.getByText("Guincho Boa Viagem").first()).toBeVisible();

  await page.goto("/passkeys");
  await button(page, /^Remover /).click();
  await page.getByTestId("sheet").getByRole("button", { name: "Remover", exact: true }).click();
  await expect(page.getByText(/Ainda não está ativado/)).toBeVisible();
  await logOut(page);
  await button(page, withKey).click();
  await expect(page.getByText(/^Não foi possível confirmar por este aparelho/)).toBeVisible();
  await expect(page).toHaveURL(/login/);
});

test("another password asks who is there, and closes the other places", async ({
  page,
  owner,
}, info) => {
  const { confirm } = words(info.project.name);
  await begin(page, owner);
  await activate(page);
  // As if the login was of more than 10 minutes ago
  await page.route("**/auth/confirmation", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), is_confirmed: false } });
  });
  await page.goto("/account");
  const change = button(page, "Alterar senha").first();
  const field = page.getByLabel("Nova senha");
  await change.click();
  await expect(page.getByText(`Para alterar a senha de ${owner.email}.`)).toBeVisible();
  await button(page, "Usar minha senha").click();
  await page.getByLabel("Senha", { exact: true }).fill("Wrong-one-1!");
  await button(page, "Confirmar").click();
  await expect(page.getByText("Senha incorreta.")).toBeVisible();
  // It was only wrong, and nobody was logged out
  await button(page, "Usar outra forma").click();
  await button(page, confirm).click();
  await expect(field).toBeVisible();

  const password = "Another-one-2!";
  await field.fill(password);
  await page.getByTestId("sheet").getByRole("button", { name: "Alterar senha" }).click();
  await expect(page.getByText(/^Senha alterada\. Os outros aparelhos/)).toBeVisible();
  await page.reload();
  await expect(change).toBeVisible();
  await expect(logIn(owner)).rejects.toThrow("WRONG_LOGIN");
  await logIn({ ...owner, password });
});

test("turned off after being used, only the password is left", async ({ page, owner }, info) => {
  const { logIn: withKey } = words(info.project.name);
  await begin(page, owner);
  await activate(page);
  await logOut(page);
  await expect(button(page, withKey)).toBeVisible();
  await takeFeature(FLAG, owner.email);
  await button(page, withKey).click();
  await expect(page.getByText("Recurso desativado.")).toBeVisible();
  await enter(page, owner);
  await page.goto("/account");
  await expect(page.getByText(owner.email).first()).toBeVisible();
  await expect(button(page, "Alterar senha")).toHaveCount(0);
  await expect(page.getByText(/rosto ou digital/)).toHaveCount(0);
  await logOut(page);
  await expect(button(page, withKey)).toHaveCount(0);
});

test("the button is only where it can work", async ({ page }, info) => {
  const { logIn: withKey } = words(info.project.name);
  const reach = (passkey: string | null) =>
    page.route("**/auth/methods", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), passkey } });
    });
  // Only some people have it, and nobody of them was ever here
  await reach("some");
  await page.goto("/login");
  await expect(button(page, "Entrar").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(button(page, withKey)).toHaveCount(0);
  await reach("everyone");
  await page.reload();
  await expect(button(page, withKey)).toBeVisible();
  // It opens an account, and doesn't create one
  await page.getByText("Criar conta").first().click();
  await expect(button(page, withKey)).toHaveCount(0);
});
