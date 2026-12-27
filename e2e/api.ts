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

let adminToken: Promise<string> | undefined;

/** With people, only for them, so that the tests of other files don't notice. */
export async function turn(
  feature: string,
  isOn: boolean,
  people?: string[]
): Promise<void> {
  adminToken ??= logIn(ADMINS.api);
  await ask(
    "PUT",
    `/admin/features/${feature}`,
    {
      enabled: isOn,
      rollout: people ? "users" : "everyone",
      percentage: 0,
      users: people ?? [],
      excluded_users: [],
    },
    await adminToken
  );
}

/** What only the admins of the platform do. */
export async function asAdmin<T>(
  method: string,
  path: string,
  body?: object
): Promise<T> {
  adminToken ??= logIn(ADMINS.api);
  return ask<T>(method, `/admin/${path}`, body, await adminToken);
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
