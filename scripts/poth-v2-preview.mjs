import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

const root = new URL("../", import.meta.url);
nextEnv.loadEnvConfig(fileURLToPath(root), true, { info() {}, error() {} });
const directory = new URL("docs/design/poth-redesign/demo-v2/", root);
const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/data.js", ["data.js", "text/javascript"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/map.js", ["map.js", "text/javascript"]],
]);

createServer(async (request, response) => {
  if (request.method !== "GET" || !["localhost:8125", "127.0.0.1:8125"].includes(request.headers.host)) {
    response.writeHead(403).end();
    return;
  }
  if (request.url === "/map-config" && request.headers["sec-fetch-site"] !== "cross-site") {
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify({ apiKey: process.env.MAP_API_KEY?.trim() || "" }));
    return;
  }
  const file = files.get(request.url);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(file[0], directory));
    response.writeHead(200, { "Content-Type": `${file[1]}; charset=utf-8` });
    response.end(body);
  } catch {
    response.writeHead(500).end();
  }
}).listen(8125, "127.0.0.1", () => console.log("Poth v2 preview at http://localhost:8125/#find"));
