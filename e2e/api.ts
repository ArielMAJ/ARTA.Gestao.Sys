/** What the tests need that isn't what they test, done without the browser. */
export const API_URL = process.env.API_URL ?? "http://localhost:5001";
const MAILBOX_URL = process.env.MAILBOX_URL ?? "http://localhost:8025";

export interface Account {
  name: string;
  email: string;
  password: string;
}

const PASSWORD = "Only-for-tests-1!";

/**
 * Each account has one login, so what runs at the same time needs different ones. They
 * are the first accounts of a new system, which `make up-e2e` makes admins.
 */
export const ADMINS = {
  page: { name: "Ada Admin", email: "e2e-page@example.com", password: PASSWORD },
  api: { name: "Ana Admin", email: "e2e-api@example.com", password: PASSWORD },
  credits: {
    name: "Alda Admin",
    email: "e2e-credits@example.com",
    password: PASSWORD,
  },
};

const random = () => Math.random().toString(36).slice(2, 10);

export const newPerson = (name = "Maria Teste"): Account => ({
  name,
  email: `e2e-${random()}${random()}@example.com`,
  password: PASSWORD,
});

/** A valid CNPJ that nobody else in the tests has. */
export function newCnpj(): string {
  const digit = (text: string) => {
    const rest =
      [...text]
        .reverse()
        .reduce((sum, char, at) => sum + Number(char) * ((at % 8) + 2), 0) % 11;
    return rest < 2 ? "0" : String(11 - rest);
  };
  const base = String(Math.floor(Math.random() * 1e12)).padStart(12, "0");
  const first = digit(base);
  return base + first + digit(base + first);
}

export async function ask<T>(
  method: string,
  path: string,
  body?: object,
  token?: string
): Promise<T> {
  const response = await fetch(API_URL + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${text}`);
  return text ? JSON.parse(text) : (undefined as T);
}

type Token = { access_token: string };

export const register = async ({ name, email, password }: Account) =>
  (await ask<Token>("POST", "/auth/register", { name, email, password }))
    .access_token;

export const logIn = async ({ email, password }: Account) =>
  (await ask<Token>("POST", "/auth/login", { email, password }))
    .access_token;

export interface Office {
  id: string;
  token: string;
  forms: { id: string; name: string }[];
}

/** A company with the forms of a towing one, and one insurer. */
export async function newCompany(
  owner: Account,
  name = "Guincho Boa Viagem"
): Promise<Office> {
  const token = await register(owner);
  const { id } = await ask<{ id: string }>(
    "POST",
    "/companies",
    { cnpj: newCnpj(), name, template: "towing" },
    token
  );
  const forms = await ask<Office["forms"]>(
    "GET",
    `/companies/${id}/forms`,
    undefined,
    token
  );
  const towing = forms.find((form) => form.name === "Guincho")!;
  await ask(
    "POST",
    `/companies/${id}/partners`,
    {
      name: "Seguros Norte",
      rates: { [towing.id]: { exit_fee: "200", km_rate: "3.5" } },
    },
    token
  );
  return { id, token, forms };
}

/** One login for all the files, which `global-setup` makes, as an account has only one */
let adminToken: Promise<string> | undefined;

/** What only the admins of the platform do. */
export async function asAdmin<T>(
  method: string,
  path: string,
  body?: object
): Promise<T> {
  adminToken ??= Promise.resolve(
    process.env.ADMIN_TOKEN ?? logIn(ADMINS.api)
  );
  return ask<T>(method, `/admin/${path}`, body, await adminToken);
}

/** With people, only for them, so that the tests of other files don't notice. */
export async function turn(
  feature: string,
  isOn: boolean,
  people?: string[]
): Promise<void> {
  await asAdmin("PUT", `features/${feature}`, {
    enabled: isOn,
    rollout: people ? "users" : "everyone",
    percentage: 0,
    users: people ?? [],
    excluded_users: [],
  });
}

interface Rules {
  key: string;
  users: string[];
}

/** One more person, without taking it from who the other tests gave it to. */
export async function giveFeature(key: string, email: string): Promise<void> {
  const users = async () =>
    (await asAdmin<Rules[]>("GET", "features")).find((one) => one.key === key)
      ?.users ?? [];
  // Two at the same time could write over each other
  for (let tries = 0; tries < 10; tries++) {
    await turn(key, true, [...new Set([...(await users()), email])]);
    await new Promise((done) => setTimeout(done, 200 + Math.random() * 300));
    if ((await users()).includes(email)) return;
  }
  throw new Error(`${email} doesn't have ${key}`);
}

const BILLING_URL = process.env.BILLING_URL ?? "http://localhost:5005";
const BILLING_KEY = "local-only-backoffice-billing-key-change-it-on-servers";
const LIMITS = [
  "people",
  "forms",
  "payers",
  "records",
  "history_days",
  "connections",
  "support_days",
];
const plan = (
  id: string,
  name: string,
  month: number,
  week: number,
  referral_percent: number,
  limits: number[]
) => ({
  id,
  name,
  prices: month ? { 1: month, 6: month * 5 } : {},
  week,
  session: 1,
  limits: Object.fromEntries(LIMITS.map((key, at) => [key, limits[at]])),
  referral_percent,
  is_highlighted: id === "team",
});

/** What a new system has for sale. The same for every test, so one of them is enough. */
export async function sell(): Promise<void> {
  const offer = async (body?: object) => {
    const answer = await fetch(`${BILLING_URL}/offer`, {
      method: body ? "PUT" : "GET",
      headers: {
        "API-KEY": BILLING_KEY,
        "X-PROJECT": "gestao",
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
    // Another test did it meanwhile
    if (answer.status === 409) return offer();
    if (!answer.ok) throw new Error(`The offer: ${await answer.text()}`);
    return (await answer.json()) as { mode: string; number: number };
  };
  const { mode, number } = await offer();
  if (mode === "on") return;
  await offer({
    mode: "on",
    number,
    changed_by: "tests",
    plans: [
      plan("free", "Grátis", 0, 0.15, 0, [1, 1, 1, 30, 3, 0, 0]),
      plan("essential", "Essencial", 5900, 1, 3, [1, 2, 3, 100, 7, 0, 5]),
      plan("team", "Equipe", 14900, 4, 5, [3, 5, 15, 500, 15, 1, 3]),
      plan("company", "Empresa", 34900, 10, 10, [10, 15, 60, 2000, 30, 3, 2]),
    ],
    packs: [
      { id: "small", price: 2000, credits: 2000 },
      { id: "medium", price: 5000, credits: 5500 },
    ],
    week_credits: 1500,
    referral_credits: 750,
  });
}

/** Someone whose emails the fake mail server refuses. */
export const unreachablePerson = (): Account => {
  const person = newPerson();
  return { ...person, email: person.email.replace("@", "@refused.") };
};

/** The newest email to someone that has a text. */
export async function emailWith(email: string, text: string) {
  const query = encodeURIComponent(`to:"${email}" "${text}"`);
  for (let tries = 0; tries < 40; tries++) {
    const found = await fetch(`${MAILBOX_URL}/api/v1/search?query=${query}`);
    const { messages } = (await found.json()) as { messages: { ID: string }[] };
    if (messages.length) {
      const mail = await fetch(`${MAILBOX_URL}/api/v1/message/${messages[0].ID}`);
      return (await mail.json()) as {
        From: { Name: string };
        Subject: string;
        Text: string;
      };
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`No email for ${email} with ${text}`);
}

/** The address of the last email to someone, from the fake mail server. */
export async function linkIn(email: string, path: string): Promise<string> {
  const read = async (what: string) =>
    (await fetch(`${MAILBOX_URL}/api/v1/${what}`)).json();
  for (let tries = 0; tries < 40; tries++) {
    const { messages } = await read(
      `search?query=${encodeURIComponent(`to:"${email}"`)}`
    );
    for (const { ID } of messages) {
      const { Text } = await read(`message/${ID}`);
      const link = Text.match(/https?:\/\/\S+/g)?.find((one: string) =>
        one.includes(path)
      );
      if (link) return link;
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`No email for ${email} with ${path}`);
}
