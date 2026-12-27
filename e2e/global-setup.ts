import { ADMINS, ask, logIn, register, turn } from "./api.js";

/** The admins are the first accounts, so they get the first numbers in a new system. */
export default async function setup() {
  for (const [name, account] of Object.entries(ADMINS)) {
    const token = await logIn(account).catch(() => register(account));
    if (name === "api") process.env.ADMIN_TOKEN = token;
    const me = await ask<{ is_admin: boolean }>("GET", "/me", undefined, token);
    if (!me.is_admin) {
      throw new Error("Start a new system for the tests with `make up-e2e`.");
    }
  }
  await turn("emails", false);
  for (const one of ["ai-capture", "ai-assistant", "mcp"]) await turn(one, true);
}
