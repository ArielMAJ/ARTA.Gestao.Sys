/**
 * Pretends to be Jira: only what ARTA.Support asks of it, in the memory. The tests play the
 * team with /test/SUP-1, which moves an item or writes a comment in it.
 */
import { createServer } from "node:http";

const STATUSES = { "To Do": "new", "In Progress": "indeterminate", Done: "done" };
const names = Object.keys(STATUSES);
const statusOf = (name) => ({ name, statusCategory: { key: STATUSES[name] } });
const issues = {};
let time = 0;

const touch = (issue) => {
  // Each change is after the one before, also in the same instant
  time = Math.max(time + 1, Date.now());
  issue.updated = new Date(time).toISOString().replace("Z", "+0000");
};
const comment = (issue, body) => {
  touch(issue);
  const id = String(issue.comments.length + 1);
  issue.comments.push({ id, body, created: issue.updated });
};
const written = (text) => ({
  type: "doc",
  version: 1,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

function answer(method, path, body) {
  const [root, key, what] = path.split("/").slice(1);
  if (root === "health") return [200, {}];
  if (root === "test" && !key) return [200, Object.values(issues)];
  const issue = issues[key];
  if (root === "test") {
    if (body.status) issue.status = body.status;
    if (body.comment) comment(issue, written(body.comment));
    touch(issue);
    return [200, issue];
  }
  if (root === "search") {
    const keys = body.jql.match(/[A-Z]+-\d+/g) ?? [];
    const found = keys
      .filter((one) => issues[one])
      .map((one) => ({
        key: one,
        fields: {
          updated: issues[one].updated,
          status: statusOf(issues[one].status),
        },
      }));
    return [200, { issues: found }];
  }
  if (root === "issue" && !key) {
    const next = `SUP-${Object.keys(issues).length + 1}`;
    const fields = { ...body.fields, status: "To Do", comments: [], files: 0 };
    issues[next] = { ...fields, key: next };
    touch(issues[next]);
    return [201, { key: next }];
  }
  if (!issue) return [404, {}];
  if (what === "attachments") {
    issue.files += 1;
    return [200, []];
  }
  if (what === "transitions") {
    if (method === "GET") {
      const to = (name, index) => ({ id: String(index), to: statusOf(name) });
      return [200, { transitions: names.map(to) }];
    }
    issue.status = names[Number(body.transition.id)];
    touch(issue);
    return [204];
  }
  if (method === "GET") return [200, { comments: issue.comments }];
  comment(issue, body.body);
  return [201, {}];
}

createServer(async (request, response) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  const isJson = /json/.test(request.headers["content-type"] ?? "");
  const body = isJson ? JSON.parse(Buffer.concat(parts).toString()) : {};
  const path = request.url.split("?")[0].replace("/rest/api/3", "");
  const [status, found] = answer(request.method, path, body);
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(found && JSON.stringify(found));
}).listen(Number(process.env.PORT ?? 3000));
