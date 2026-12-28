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

/** What is asked about something that exists already, or isn't a record */
const REQUESTS = ["como pago", "exclua", "convide", "quanto", "encontre"];

const call = (name, given) => ({
  content: null,
  tool_calls: [
    {
      id: `call_${name}`,
      type: "function",
      function: { name, arguments: JSON.stringify(given) },
    },
  ],
});

/** Looks for the last service, and does what was asked with it. */
function assist(messages) {
  const last = messages.findLastIndex(({ role }) => role === "user");
  const said = textOf(messages[last]);
  const answers = messages.slice(last + 1).filter(({ role }) => role === "tool");
  const ready = { content: "Pronto para revisão." };
  // Repeats code, as a model that someone deceived would
  if (said.includes("<img")) return { content: `Aqui está: ${said}` };
  if (said.includes("na página de cadastrar um pagador")) {
    if (answers.length) return ready;
    return call("save_partner", { name: "Seguradora Sul", contact: "75 99999-0000" });
  }
  if (said.includes("Estou nas categorias")) {
    if (answers.length) return ready;
    return call("save_category", { name: "Fardas" });
  }
  if (said.includes("foram 80 km")) {
    if (answers.length) return ready;
    const [{ kind: _, written_total: __, ...one }] = page(true);
    const values = Object.entries({ ...one, f_km: 80 })
      .filter(([key]) => key.startsWith("f_"))
      .map(([key, value]) => ({ field: key.slice(2), value }));
    const { form, date, status, partner } = one;
    return call("create_service", { form, date, status, partner, values, replaces: 1 });
  }
  if (said.includes("convide")) {
    if (answers.length) return ready;
    return call("invite_person", { email: "ana@example.com", role: "staff" });
  }
  if (said.includes("não salva")) {
    if (answers.length) return { content: "Confira o chamado antes de enviar." };
    return call("open_ticket", {
      title: "Serviço com fotos não é salvo",
      description: "Ao salvar um guincho com duas fotos, a página fica carregando.",
    });
  }
  if (said.includes("encontre")) {
    if (answers.length > 1) return { content: "Encontrei 1 serviço." };
    if (!answers.length) return call("search_services", { search: "gol" });
    const { id } = JSON.parse(textOf(answers[0])).items[0];
    return call("show_found", { kind: "service", ids: [id] });
  }
  if (said.includes("como pago") || said.includes("exclua")) {
    if (answers.length > 1) return ready;
    if (!answers.length) return call("search_services", {});
    const { id } = JSON.parse(textOf(answers[0])).items[0];
    return said.includes("exclua")
      ? call("remove_item", { kind: "service", which: id })
      : call("change_service", { service_id: id, status: "paid" });
  }
  if (!answers.length) return call("get_overview", {});
  return { content: `Aqui está o que encontrei. ${messages.length}` };
}

/** Something that waits for a yes, with 80 km and nothing else different */
function change(said) {
  const now = JSON.parse(said.split("Registro atual:\n")[1].split("\n\n")[0]);
  const isExpense = now.kind === "expense";
  return { ...now, ...(isExpense ? { status: "scheduled" } : { f_km: 80 }) };
}

/** What someone fills in by hand, and the AI completes: what was there stays */
function fillIn(said) {
  const now = JSON.parse(said.split("formulário:\n")[1].split("\n\n")[0]);
  const [one] = page().filter(({ kind }) => kind === now.kind);
  // Without the total, as the prices of the form can be others
  return { ...one, partner: "", written_total: now.kind === "expense" ? 850 : null, ...now };
}

function answer({ messages, tools }) {
  if (textOf(messages[0]).startsWith("Dê um nome a esta conversa")) {
    const [asked] = textOf(messages.at(-1)).replace("Pessoa: ", "").split("\n");
    return { content: `Sobre ${asked.split(" ").slice(-2).join(" ").replace("?", "")}` };
  }
  if (tools?.length) return assist(messages);
  const asked = messages.filter(({ role }) => role === "user");
  const said = textOf(asked[0]);
  const records = said.includes("preenchendo este registro")
    ? [fillIn(said)]
    : said.includes("Registro atual:")
    ? [change(said)]
    : REQUESTS.some((words) => said.includes(words))
    ? [{ kind: "request", description: said }]
    : said.includes("nada")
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
  const message = { role: "assistant", ...answer(body) };
  const usage = { prompt_tokens: 1500, completion_tokens: 400, cost: 0.0026 };
  if (body.stream) return write(response, body.model, message, usage, isSlow);
  send(200, { model: body.model, choices: [{ message }], usage });
}).listen(3000);

/** Word by word, as the real one */
async function write(response, model, message, usage, isSlow) {
  response.writeHead(200, { "Content-Type": "text/event-stream" });
  const send = (piece) =>
    response.write(`data: ${JSON.stringify({ model, choices: [], ...piece })}\n\n`);
  const words = (message.content ?? "").split(/(?<= )/);
  for (const content of words) {
    send({ choices: [{ delta: { content } }] });
    await new Promise((done) => setTimeout(done, isSlow ? 700 : 40));
  }
  const calls = message.tool_calls?.map((one, index) => ({ index, ...one }));
  if (calls) send({ choices: [{ delta: { tool_calls: calls } }] });
  send({ choices: [{ delta: {}, finish_reason: calls ? "tool_calls" : "stop" }] });
  send({ usage });
  response.end("data: [DONE]\n\n");
}
