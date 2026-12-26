/**
 * Pretends to be the AI Gateway, with answers that are always the same. It is for the tests
 * and for who has no key: it doesn't read anything.
 */
import { createServer } from "node:http";

const today = () => new Date().toISOString().slice(0, 10);

/** What a page of the notebook would give. Its first reading has a wrong digit. */
const page = (isSecondLook) => [
  {
    kind: "service",
    form: "Guincho",
    date: today(),
    status: "done",
    partner: "Seguros Norte",
    f_protocol: "11225566",
    f_vehicle_model: "Gol",
    f_vehicle_color: "Prata",
    f_vehicle_plate: "ABC1D23",
    f_origin: "Feira",
    f_destination: "Serrinha",
    f_km: isSecondLook ? 340 : 310,
    f_exit_fee: 200,
    f_km_rate: 3.5,
    written_total: 1250,
  },
  {
    kind: "service",
    form: "Guincho",
    date: today(),
    status: "done",
    partner: "Seguros Norte",
    f_protocol: "11225588",
    f_vehicle_plate: "BRA2E19",
    f_origin: "Cachoeira",
    f_destination: "Santo Amaro",
    f_km: 60,
    f_exit_fee: 180,
    f_km_rate: 3.4,
    // It isn't what the numbers give, and stays like this to be checked by a person
    written_total: 284,
  },
  {
    kind: "expense",
    date: today(),
    category: "fuel",
    supplier: "Posto Exemplo",
    description: "Diesel",
    written_total: 850,
  },
];

/** What someone says to change how the company works. */
const SETUPS = [
  {
    kind: "partner",
    name: "Seguradora Sul",
    contact: "75 99999-0000",
    form: "Guincho",
    f_exit_fee: 210,
  },
  { kind: "category", name: "Fardas" },
  {
    kind: "form",
    name: "Lavagem",
    fields: [{ label: "Preço da lavagem", type: "money" }],
  },
  {
    kind: "field",
    form: "Guincho",
    fields: [{ label: "Número da apólice", type: "text" }],
  },
];

const textOf = ({ content }) =>
  typeof content === "string"
    ? content
    : (content ?? []).map(({ text }) => text ?? "").join(" ");

function answer({ messages, tools }) {
  if (tools?.length) {
    const used = messages.findLast(({ role }) => role === "tool");
    if (used) return { content: `Aqui está o que encontrei. ${messages.length}` };
    return {
      content: null,
      tool_calls: [
        {
          id: "call_1",
          type: "function",
          function: { name: "get_overview", arguments: "{}" },
        },
      ],
    };
  }
  const asked = messages.filter(({ role }) => role === "user");
  const said = textOf(asked[0]);
  const records = said.includes("nada")
    ? []
    : said.includes("cadastra")
      ? SETUPS
      : page(asked.length > 1);
  return { content: JSON.stringify({ heard: said.includes("devagar") ? said : "", records }) };
}

createServer(async (request, response) => {
  const send = (status, body) =>
    response
      .writeHead(status, { "Content-Type": "application/json" })
      .end(JSON.stringify(body));
  if (request.url === "/health") return send(200, { status: "ok" });
  if (request.url !== "/v1/chat/completions") return send(404, {});
  let text = "";
  for await (const part of request) text += part;
  const body = JSON.parse(text);
  // Time to see the app waiting
  const isSlow = textOf(body.messages.findLast(({ role }) => role === "user"))
    .includes("devagar");
  await new Promise((done) => setTimeout(done, isSlow ? 5000 : 600));
  send(200, {
    model: body.model,
    choices: [{ message: { role: "assistant", ...answer(body) } }],
    usage: { prompt_tokens: 1500, completion_tokens: 400, cost: 0.0026 },
  });
}).listen(3000);
