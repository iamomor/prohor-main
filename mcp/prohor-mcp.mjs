#!/usr/bin/env node
// PROHOR MCP server: read-only tools over Barta and the "Hey Prohor" voice commands.
// No patient data, no write tools: Barta is asked without saving, and voice commands are only parsed, never run.
// Start: `npm run mcp` (stdio). PROHOR_URL points at a running PROHOR (default http://localhost:3000).
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { loadTs } from "../src/features/voice/load-ts.mjs";

// The voice code is plain TypeScript; load-ts strips the types so this server uses the exact same parser as the app.
const { parseVoiceCommand } = await loadTs(new URL("../src/features/voice/voice-commands.ts", import.meta.url));
const { commandsForPath } = await loadTs(new URL("../src/features/voice/voice-actions.ts", import.meta.url));

const baseUrl = new URL(process.env.PROHOR_URL || "http://localhost:3000");
if (!/^https?:$/u.test(baseUrl.protocol)) throw new Error("PROHOR_URL must be an http(s) address.");

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const reply = (text, isError = false) => ({ content: [{ type: "text", text }], ...(isError && { isError }) });

/** Turns Barta's validated answer into plain text, keeping its sources and limits. Never adds medical content. */
function describe(answer) {
  if (answer.status === "grounded") {
    const sources = answer.citations.map((c) => `- ${c.title} — ${c.publisher} — ${c.url}`).join("\n");
    const limits = (answer.limitations ?? []).map((l) => `- ${l}`).join("\n");
    return `${answer.answer}\n\nSources:\n${sources}${limits ? `\n\nLimits:\n${limits}` : ""}`;
  }
  const urgent = answer.reason === "urgent_care" || answer.reason === "crisis_support";
  const suggestions = answer.suggestions?.length ? `\n\nYou could ask:\n${answer.suggestions.map((s) => `- ${s}`).join("\n")}` : "";
  return `${urgent ? "URGENT: " : ""}${answer.message}${suggestions}`;
}

const server = new McpServer({ name: "prohor", version: "1.0.0" });

server.registerTool("ask_barta", {
  title: "Ask Barta",
  description: "Ask PROHOR's Barta a pregnancy or newborn-care question in Bangla or English. Returns Barta's educational answer with its sources (its limits say when an answer came from the internet and is not doctor-checked), a clarification, or urgent-help guidance. Barta checks for danger signs first. Nothing is saved.",
  inputSchema: z.object({
    question: z.string().trim().min(1).max(1200),
    language: z.enum(["bn", "en"]).default("bn"),
  }),
  annotations: { ...readOnly, openWorldHint: true },
}, async ({ question, language }) => {
  let response;
  try {
    response = await fetch(new URL("/api/ai/chat", baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, language, retention: { mode: "ephemeral" } }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return reply(`Could not reach Barta at ${baseUrl.origin}. Is PROHOR running?`, true);
  }
  if (response.status === 429) return reply("Barta is busy. Try again in a minute.", true);
  if (!response.ok) return reply(`Barta could not answer (HTTP ${response.status}).`, true);
  return reply(describe(await response.json()));
});

server.registerTool("understand_voice_command", {
  title: "Understand a voice command",
  description: "Show how PROHOR's voice assistant understands a spoken sentence (Bangla or English): the typed, allow-listed action it maps to. The action is not run; in the app it runs only on the mother's device, with her confirmation where needed.",
  inputSchema: z.object({ text: z.string().trim().min(1).max(500) }),
  annotations: readOnly,
}, async ({ text }) => reply(`${JSON.stringify(parseVoiceCommand(text), null, 2)}\n\n(Understood only; not run.)`));

server.registerTool("list_voice_commands", {
  title: "List voice commands",
  description: "List example \"Hey Prohor\" voice commands, in English and Bangla, for a PROHOR page.",
  inputSchema: z.object({ page: z.string().regex(/^\/[\w/-]*$/u).max(100).default("/") }),
  annotations: readOnly,
}, async ({ page }) => reply(commandsForPath(page).map((w) => `- ${w.en} / ${w.bn}`).join("\n")));

await server.connect(new StdioServerTransport());
