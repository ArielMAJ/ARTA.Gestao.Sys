/**
 * Pretends to be the ARTA account, by OpenID Connect, for the backoffice. There are no
 * passwords: whoever opens it chooses who to be. It is only for your own computer.
 */
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
  timingSafeEqual,
} from "node:crypto";
import { createServer } from "node:http";

const { PUBLIC_URL, CLIENT_ID, CLIENT_SECRET, REDIRECT_URI } = process.env;
/** The backoffice lets the first two in, in ADMIN_IDS */
const PEOPLE = {
  "5a6c1f0e-0000-4000-8000-000000000ada": "Ada Admin",
  "5a6c1f0e-0000-4000-8000-000000000a2a": "Ana Admin",
  bia: "Bia Visitante",
};

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const KEY = { ...publicKey.export({ format: "jwk" }), kid: "one", use: "sig" };
/** What was asked with each code, which works once */
const codes = new Map();

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const hash = (text) => createHash("sha256").update(text).digest();
const isSame = (one, other) => timingSafeEqual(hash(one), hash(other));

function tokenFor({ who, nonce }) {
  const now = Math.floor(Date.now() / 1000);
  const text = [
    encode({ alg: "RS256", kid: KEY.kid }),
    encode({
      iss: PUBLIC_URL,
      aud: CLIENT_ID,
      sub: who,
      name: PEOPLE[who],
      nonce,
      iat: now,
      exp: now + 600,
      auth_time: now,
    }),
  ].join(".");
  const signature = sign("RSA-SHA256", Buffer.from(text), privateKey);
  return `${text}.${signature.toString("base64url")}`;
}

const isKnown = (query) =>
  query.get("client_id") === CLIENT_ID &&
  query.get("redirect_uri") === REDIRECT_URI &&
  query.get("code_challenge_method") === "S256";

function choose(query) {
  const links = Object.entries(PEOPLE).map(([who, name]) => {
    const next = new URLSearchParams(query);
    next.set("who", who);
    return `<p><a href="/enter?${next.toString().replaceAll("&", "&amp;")}">${name}</a></p>`;
  });
  return `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Pretend ARTA account</title>
<h1>Who are you?</h1>${links.join("")}`;
}

/** Back to the backoffice, with a code */
function enter(query) {
  const code = randomBytes(16).toString("hex");
  codes.set(code, {
    who: query.get("who"),
    nonce: query.get("nonce"),
    challenge: query.get("code_challenge"),
  });
  const back = new URL(REDIRECT_URI);
  back.searchParams.set("code", code);
  back.searchParams.set("state", query.get("state") ?? "");
  back.searchParams.set("iss", PUBLIC_URL);
  return back.href;
}

function exchange(form, authorization = "") {
  const given = Buffer.from(authorization.replace("Basic ", ""), "base64");
  if (!isSame(given.toString(), `${CLIENT_ID}:${CLIENT_SECRET}`)) return null;
  const asked = codes.get(form.get("code"));
  codes.delete(form.get("code"));
  const challenge = hash(form.get("code_verifier") ?? "").toString("base64url");
  return asked?.challenge === challenge ? tokenFor(asked) : null;
}

createServer(async (request, response) => {
  const { pathname, searchParams: query } = new URL(request.url, PUBLIC_URL);
  const answer = (status, body, type = "application/json") =>
    response.writeHead(status, { "Content-Type": type }).end(body);
  switch (`${request.method} ${pathname}`) {
    case "GET /health":
      return answer(200, "{}");
    case "GET /oauth/keys":
      return answer(200, JSON.stringify({ keys: [KEY] }));
    case "GET /oauth/authorize":
      if (!isKnown(query)) return answer(400, "{}");
      return answer(200, choose(query), "text/html");
    case "GET /enter":
      if (!isKnown(query) || !Object.hasOwn(PEOPLE, query.get("who") ?? ""))
        return answer(400, "{}");
      return response.writeHead(303, { Location: enter(query) }).end();
    case "POST /oauth/token": {
      let body = "";
      for await (const part of request) body += part;
      const token = exchange(
        new URLSearchParams(body),
        request.headers.authorization
      );
      return token
        ? answer(200, JSON.stringify({ id_token: token }))
        : answer(400, JSON.stringify({ error: "invalid_grant" }));
    }
  }
  return answer(404, "{}");
}).listen(3000);
