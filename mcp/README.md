# PROHOR MCP server

This is a read-only [Model Context Protocol](https://modelcontextprotocol.io) server. Any MCP client (Claude Desktop, Claude Code, Cursor, the MCP Inspector) can use it to ask Barta questions and see how "Hey Prohor" understands speech.

It is the first step of item 9 in `docs/barta-voice/PROHOR_Voice_Assistant_Roadmap_BN.md` (a public MCP server for reviewed information only). It has no write tools, no sign-in and no patient data.

## Tools

| Tool | What it does |
|---|---|
| `ask_barta` | Sends a question (Bangla or English) to PROHOR's `/api/ai/chat` and returns Barta's answer with its reviewed sources and limits, a clarification, or urgent-help guidance. Barta's safety check runs first. The answer is never saved (`retention: ephemeral`). |
| `understand_voice_command` | Runs the app's own voice parser (`src/features/voice/voice-commands.ts`) on a sentence and returns the typed, allow-listed action. The action is never run. |
| `list_voice_commands` | Lists example voice commands for a PROHOR page, from `commandsForPath`. |

Every tool is marked `readOnlyHint: true`. The server adds no medical text of its own: it passes on Barta's validated answer as it is.

## Run

PROHOR must be running for `ask_barta` (`npm run dev`, or set `PROHOR_URL` to a deployed PROHOR).

```bash
npm run mcp        # stdio server
npm run test:mcp   # protocol tests (start the server and talk MCP to it)
```

Client config (Claude Desktop `claude_desktop_config.json`, or `.mcp.json` for Claude Code):

```json
{
  "mcpServers": {
    "prohor": {
      "command": "node",
      "args": ["<path to repo>/mcp/prohor-mcp.mjs"],
      "env": { "PROHOR_URL": "http://localhost:3000" }
    }
  }
}
```

## Limits

- It only uses stdio: there is no hosted HTTP endpoint yet.
- `ask_barta` uses Barta's normal per-client rate limit (20 per minute).
- Node prints an "ExperimentalWarning" for `stripTypeScriptTypes` on stderr. This is harmless, and stdout carries only MCP messages.
