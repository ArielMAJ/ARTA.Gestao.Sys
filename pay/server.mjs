/**
 * Pretends to be Stripe, as much of it as ARTA.Billing uses: its API, the page where
 * people pay, the one where they change the card, and the webhooks. No money moves, and
 * nothing is kept after it stops. It is only for your own computer.
 */
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const { PUBLIC_URL, WEBHOOK_URL, WEBHOOK_SECRET, SECRET_KEY } = process.env;
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);
/** Everything that was made, by its id */
const known = new Map();

const make = (kind, fields) => {
  const id = fields.id ?? `${kind}_${randomBytes(9).toString("hex")}`;
  known.set(id, { ...fields, id, created: now() });
  return known.get(id);
};

/** `items[0][price]=x`, as Stripe reads it. A Map, as the names come from outside */
function unpack(form) {
  const whole = new Map();
  for (const [name, value] of new URLSearchParams(form)) {
    const keys = name.match(/[^[\]]+/g) ?? [];
    let place = whole;
    for (const key of keys.slice(0, -1)) {
      if (!(place.get(key) instanceof Map)) place.set(key, new Map());
      place = place.get(key);
    }
    place.set(keys.at(-1), value);
  }
  const plain = (one) => {
    if (!(one instanceof Map)) return one;
    const keys = [...one.keys()];
    return keys.length && keys.every((key) => /^\d+$/.test(key))
      ? [...one.values()].map(plain)
      : Object.fromEntries([...one].map(([key, value]) => [key, plain(value)]));
  };
  return plain(whole);
}

/** As the real one, it tries again when nobody answers. */
async function tell(type, object, tries = 5) {
  const body = JSON.stringify({
    id: `evt_${randomBytes(9).toString("hex")}`,
    type,
    data: { object },
  });
  for (let left = tries; left > 0; left--) {
    const at = now();
    const signed = createHmac("sha256", WEBHOOK_SECRET)
      .update(`${at}.${body}`)
      .digest("hex");
    try {
      const heard = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: { "Stripe-Signature": `t=${at},v1=${signed}` },
        body,
      });
      if (heard.ok) return;
      console.error(`${type}: ${heard.status}`);
    } catch (error) {
      console.error(`${type}: ${error.message}`);
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
}

const offOf = ({ discounts }) =>
  Array.isArray(discounts)
    ? discounts.reduce(
        (sum, { coupon }) => sum + Number(known.get(coupon)?.percent_off ?? 0),
        0
      )
    : 0;
const itemOf = (one) => one.items.data[0];

/** A payment that already worked */
function invoice(one, percentOff = 0, amount = undefined) {
  const full = amount ?? itemOf(one).price.unit_amount;
  return make("in", {
    status: "paid",
    currency: itemOf(one).price.currency,
    amount_paid: Math.round((full * (100 - percentOff)) / 100),
    status_transitions: { paid_at: now() },
    payments: {
      data: [
        {
          status: "paid",
          payment: { payment_intent: `pi_${randomBytes(9).toString("hex")}` },
        },
      ],
    },
    parent: {
      subscription_details: { subscription: one.id, metadata: one.metadata },
    },
    lines: {
      data: [
        {
          parent: {
            subscription_item_details: { proration: amount !== undefined },
          },
        },
      ],
    },
  });
}

function change(one, body) {
  const events = [];
  if ("cancel_at_period_end" in body) {
    one.cancel_at_period_end = body.cancel_at_period_end === "true";
  }
  if (body.items) {
    const before = itemOf(one).price.unit_amount;
    itemOf(one).price = known.get(body.items[0].price);
    if (body.proration_behavior === "always_invoice") {
      const difference = Math.max(100, itemOf(one).price.unit_amount - before);
      events.push(["invoice.paid", invoice(one, 0, difference)]);
    }
  }
  if (body.trial_end === "now") {
    const months = Number(itemOf(one).price.recurring.interval_count);
    itemOf(one).current_period_end = now() + 30 * months * DAY;
    Object.assign(one, { status: "active", trial_end: now() });
    events.push(["invoice.paid", invoice(one, offOf(body))]);
  }
  events.unshift(["customer.subscription.updated", one]);
  setTimeout(async () => {
    for (const [type, object] of events) await tell(type, object);
  }, 50);
  return one;
}

/** Null when there is nothing in that address */
function api(method, path, body) {
  const [kind, id, action] = path;
  const [group, , sessionId, sessionAction] = path;
  if (method === "POST" && !id) {
    switch (kind) {
      case "customers":
        return make("cus", body);
      case "products":
        return make("prod", body);
      case "coupons":
        return make("off", body);
      case "prices":
        return make("price", { ...body, unit_amount: Number(body.unit_amount) });
    }
  }
  if (group === "prices" && !id) {
    const data = [...known.values()].filter(
      (one) => one.lookup_key && one.lookup_key === body.lookup_keys[0]
    );
    return { object: "list", data, has_more: false };
  }
  if (group === "checkout") {
    if (method === "GET") return known.get(sessionId);
    if (sessionAction === "expire") {
      return Object.assign(known.get(sessionId), { status: "expired" });
    }
    const page = make("cs", {
      ...body,
      status: "open",
      payment_status: "unpaid",
    });
    page.url = `${PUBLIC_URL}/pay/${page.id}`;
    return page;
  }
  if (group === "billing_portal") {
    const back = encodeURIComponent(body.return_url);
    return { id: "bps", url: `${PUBLIC_URL}/portal?back=${back}` };
  }
  const one = known.get(id);
  if (!one || action) return null;
  if (method === "GET") return one;
  if (kind === "subscriptions") {
    if (method === "DELETE") return Object.assign(one, { status: "canceled" });
    return change(one, body);
  }
  return Object.assign(one, body);
}

const isPlan = (page) => page.mode === "subscription";
const amountOf = (page) => {
  const [line] = page.line_items;
  const full = isPlan(page)
    ? known.get(line.price).unit_amount
    : Number(line.price_data.unit_amount);
  return Math.round((full * (100 - offOf(page))) / 100);
};
const currencyOf = ({ line_items: [line] }) =>
  line.price_data?.currency ?? known.get(line.price).currency;
const trialOf = (page) => Number(page.subscription_data?.trial_period_days ?? 0);

/** What happens after someone pays. */
async function pay(page, card) {
  page.status = "complete";
  if (!isPlan(page)) {
    Object.assign(page, {
      payment_status: "paid",
      amount_total: amountOf(page),
      currency: currencyOf(page),
      payment_intent: `pi_${randomBytes(9).toString("hex")}`,
    });
    return tell("checkout.session.completed", page);
  }
  const days = trialOf(page);
  const price = known.get(page.line_items[0].price);
  const months = Number(price.recurring.interval_count);
  const ends = now() + (days || 30 * months) * DAY;
  const one = make("sub", {
    status: days ? "trialing" : "active",
    trial_end: days ? ends : null,
    cancel_at_period_end: false,
    cancel_at: null,
    metadata: page.subscription_data.metadata,
    // Another card each time, unless the person says which one
    default_payment_method: {
      id: "pm",
      card: { fingerprint: card || randomBytes(9).toString("hex") },
    },
    items: { data: [{ id: "si", price, current_period_end: ends }] },
  });
  page.subscription = one.id;
  await tell("customer.subscription.created", one);
  await tell("checkout.session.completed", page);
  if (!days) await tell("invoice.paid", invoice(one, offOf(page)));
}

const escape = (text) =>
  String(text).replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);
const show = (title, inside) => `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<style>body{font:16px system-ui;max-width:26rem;margin:12vh auto;padding:0 1rem}
button,a{display:block;font:inherit;padding:.8rem;margin:.6rem 0;width:100%;box-sizing:border-box;text-align:center}</style>
<h1>${escape(title)}</h1>${inside}</html>`;

/** Only back to the app, as the addresses come in the request */
const isOurs = (address) => /^http:\/\/localhost(:\d+)?\//.test(address ?? "");

const read = async (request) => {
  let text = "";
  for await (const piece of request) {
    text += piece;
    if (text.length > 100_000) throw new Error("too large");
  }
  return text;
};

createServer(async (request, response) => {
  const send = (status, type, body, more = {}) =>
    response.writeHead(status, { "Content-Type": type, ...more }).end(body);
  const json = (status, body) =>
    send(status, "application/json", JSON.stringify(body));
  const page = (body, status = 200) =>
    send(status, "text/html; charset=utf-8", body);
  try {
    const { pathname, search, searchParams } = new URL(
      request.url,
      "http://pay"
    );
    if (pathname === "/health") return json(200, { status: "ok" });
    const [first, ...rest] = pathname.slice(1).split("/");

    if (first === "v1") {
      if (request.headers.authorization !== `Bearer ${SECRET_KEY}`) {
        return json(401, { error: { type: "invalid_request_error" } });
      }
      const body = unpack((await read(request)) || search.slice(1));
      if (request.method === "POST" && !rest[1] && known.has(body.id)) {
        const code = "resource_already_exists";
        return json(400, { error: { type: "invalid_request_error", code } });
      }
      const found = api(request.method, rest, body);
      return found
        ? json(200, found)
        : json(404, {
            error: { type: "invalid_request_error", code: "resource_missing" },
          });
    }

    if (first === "portal" && isOurs(searchParams.get("back"))) {
      const back = escape(searchParams.get("back"));
      return page(
        show("Pretend portal", `<p>The card and the receipts.</p><a href="${back}">Back</a>`)
      );
    }

    const asked = first === "pay" && known.get(rest[0]);
    if (asked?.line_items && isOurs(asked.success_url)) {
      if (asked.status !== "open") return page(show("This page is over", ""), 410);
      if (request.method === "POST") {
        // The person comes back before the news arrive, as it can happen
        void pay(asked, new URLSearchParams(await read(request)).get("card"));
        return send(303, "text/plain", "", { Location: asked.success_url });
      }
      const amount = (amountOf(asked) / 100).toFixed(2);
      const symbol = currencyOf(asked) === "usd" ? "US$" : "R$";
      const days = trialOf(asked);
      return page(
        show(
          "Pretend payment",
          `<p>${days ? `${days} days free, then` : "Total:"} ${symbol} ${amount}</p>
          <form method="post"><input name="card" placeholder="Another card" aria-label="Card"><button>Pay</button></form>
          <a href="${escape(asked.cancel_url)}">Back</a>`
        )
      );
    }
    return page(show("Not found", ""), 404);
  } catch (error) {
    console.error(error);
    return json(500, { error: { type: "api_error" } });
  }
}).listen(Number(process.env.PORT ?? 3000), "0.0.0.0");
