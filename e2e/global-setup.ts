import { turn } from "./api.js";

/** What is on for everyone, as it is online. */
export default async function setup() {
  await turn("emails", false);
  for (const one of ["ai-assistant", "mcp"]) await turn(one, true);
}
