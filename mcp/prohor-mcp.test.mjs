// Speaks real MCP (newline-delimited JSON-RPC over stdio) to the server process, with a fake Barta behind it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const serverFile = fileURLToPath(new URL("./prohor-mcp.mjs", import.meta.url));
const received = [];
let reply = () => ({ status: 200, body: {} });

const fakeBarta = createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => { raw += chunk; });
  req.on("end", () => {
    received.push({ method: req.method, url: req.url, body: JSON.parse(raw || "{}") });
    const { status, body } = reply();
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  });
});
await new Promise((done) => fakeBarta.listen(0, "127.0.0.1", done));
const bartaUrl = `http://127.0.0.1:${fakeBarta.address().port}`;

function startClient(env) {
  const child = spawn(process.execPath, [serverFile], { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map();
  let buffer = "";
  let id = 0;
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    }
  });
  const request = (method, params) => new Promise((resolve, reject) => {
    const myId = ++id;
    const timer = setTimeout(() => reject(new Error(`no reply to ${method}`)), 15000);
    waiting.set(myId, (message) => { clearTimeout(timer); resolve(message); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: myId, method, params })}\n`);
  });
  const notify = (method) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method })}\n`);
  return { child, request, notify };
}

async function connect(env = { PROHOR_URL: bartaUrl }) {
  const client = startClient(env);
  const init = await client.request("initialize", {
    protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "prohor-test", version: "1.0.0" },
  });
  assert.equal(init.result.serverInfo.name, "prohor");
  client.notify("notifications/initialized");
  clients.push(client);
  return client;
}

const clients = [];
after(() => { for (const c of clients) c.child.kill(); fakeBarta.close(); });

const text = (response) => response.result.content.map((part) => part.text).join("\n");

test("lists exactly the three read-only tools", async () => {
  const client = await connect();
  const { result } = await client.request("tools/list", {});
  assert.deepEqual(result.tools.map((t) => t.name).sort(), ["ask_barta", "list_voice_commands", "understand_voice_command"]);
  for (const tool of result.tools) assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} is read-only`);
});

test("ask_barta returns Barta's answer with its source, asked without saving", async () => {
  reply = () => ({ status: 200, body: {
    status: "grounded", answer: "Eat iron-rich foods such as lentils.", confidence: "high",
    citations: [{ title: "Antenatal care guide", publisher: "WHO", url: "https://www.who.int/anc" }],
    limitations: ["Educational information only."],
  } });
  const client = await connect();
  const response = await client.request("tools/call", { name: "ask_barta", arguments: { question: "What should I eat?", language: "en" } });
  assert.equal(response.result.isError ?? false, false);
  const said = text(response);
  assert.match(said, /Eat iron-rich foods such as lentils\./);
  assert.match(said, /Antenatal care guide — WHO — https:\/\/www\.who\.int\/anc/);
  assert.match(said, /Educational information only\./);
  const sent = received.at(-1);
  assert.equal(sent.url, "/api/ai/chat");
  assert.deepEqual(sent.body, { question: "What should I eat?", language: "en", retention: { mode: "ephemeral" } });
});

test("ask_barta passes on an urgent-care message unchanged", async () => {
  reply = () => ({ status: 200, body: {
    status: "abstained", answer: null, citations: [], reason: "urgent_care", action_level: "urgent",
    message: "Heavy bleeding needs care now. Call 999.",
  } });
  const client = await connect();
  const response = await client.request("tools/call", { name: "ask_barta", arguments: { question: "heavy bleeding", language: "en" } });
  assert.match(text(response), /^URGENT: Heavy bleeding needs care now\. Call 999\./);
});

test("ask_barta says it cannot reach Barta instead of answering itself", async () => {
  const client = await connect({ PROHOR_URL: "http://127.0.0.1:9" });
  const response = await client.request("tools/call", { name: "ask_barta", arguments: { question: "What should I eat?", language: "en" } });
  assert.equal(response.result.isError, true);
  assert.match(text(response), /could not reach Barta/i);
});

test("understand_voice_command returns the typed action without running it", async () => {
  const client = await connect();
  const response = await client.request("tools/call", { name: "understand_voice_command", arguments: { text: "বার্তা খোলো" } });
  const said = text(response);
  assert.match(said, /"type": "open"/);
  assert.match(said, /"module": "barta"/);
  assert.match(said, /not run/i);
});

test("list_voice_commands gives the spoken examples for a page", async () => {
  const client = await connect();
  const response = await client.request("tools/call", { name: "list_voice_commands", arguments: { page: "/app/poth" } });
  const said = text(response);
  assert.match(said, /Open Barta/);
  assert.match(said, /Find care in Gazipur/);
});
