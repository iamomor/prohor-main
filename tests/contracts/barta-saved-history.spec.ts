import { test, expect } from "@playwright/test";
import fs from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { bartaRequestSchema, bartaAnswerSchema } from "../../src/lib/contracts/barta";
import { getBartaSafetyResponse } from "../../src/features/barta/safety-gate";

const userId = "a6000000-0000-4000-8000-000000000011";
function wrapper(failure: "read" | "insert" | "none") {
  const chain = {
    select() { return this; }, eq() { return this; },
    async maybeSingle() { return failure === "read" ? { error: { code: "unavailable" }, data: null } : { data: null }; },
    async insert() { return failure === "insert" ? { error: { code: "unavailable" } } : {}; },
  };
  const dependencies: Record<string, unknown> = {
    zod: { z },
    "@/lib/api-response": { jsonNoStore: (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } }) },
    "@/lib/auth/validation": { boundedJson: (request: Request) => request.json(), sameOriginPost: () => true, siteOrigin: () => "https://example.test" },
    "@/lib/auth/access": { readIdentity: async () => ({ status: 200, profile: { user_id: userId } }) },
    "@/lib/supabase/server": { createServerSupabase: async () => ({ from: () => chain }) },
    "@/lib/contracts/barta": { bartaRequestSchema, bartaAnswerSchema },
    "@/features/barta/safety-gate": { getBartaSafetyResponse },
    "@/features/barta/question-bank-routing": { getBankSafety: () => undefined },
  };
  const code = ts.transpileModule(fs.readFileSync("src/features/barta/save-chat-response.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loadedModule = { exports: {} as { withSavedBartaHistory: (request: Request, answer: (request: Request) => Promise<Response>) => Promise<Response> } };
  new Function("require", "module", "exports", code)((name: string) => {
    if (!(name in dependencies)) throw new Error("Unexpected dependency");
    return dependencies[name];
  }, loadedModule, loadedModule.exports);
  return loadedModule.exports.withSavedBartaHistory;
}

test("saved replies accept the framework Request shape and preserve the normal answer input", async () => {
  const original = new Request("https://example.test/api/ai/chat", { method: "POST",
    headers: { "Content-Type": "application/json", "X-Prohor-Account": userId, "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ question: "Hello", language: "en",
      retention: { mode: "saved", confirmed: true, conversationId: crypto.randomUUID() } }) });
  const frameworkRequest = { url: original.url, method: original.method, headers: original.headers, clone: () => original.clone() } as Request;
  const response = await wrapper("none")(frameworkRequest, async request => {
    expect(request.url).toBe(original.url);
    expect(request.headers.get("X-Prohor-Account")).toBe(userId);
    expect(await request.json()).toMatchObject({ question: "Hello", retention: { mode: "ephemeral" } });
    return Response.json({ status: "conversation", answer: null, citations: [], message: "Hello", audioTicket: `1797190000000.${"a".repeat(64)}` });
  });
  expect(response.status).toBe(200);
});

for (const failure of ["read", "insert"] as const) {
  test(`fixed urgent guidance survives a history ${failure} failure with an honest unsaved notice`, async () => {
    const request = new Request("https://example.test/api/ai/chat", { method: "POST",
      headers: { "Content-Type": "application/json", "X-Prohor-Account": userId, "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ question: "I am bleeding heavily", language: "en",
        retention: { mode: "saved", confirmed: true, conversationId: crypto.randomUUID() } }) });
    const safety = getBartaSafetyResponse("I am bleeding heavily", "en");
    expect(safety?.status).toBe("abstained");
    const response = await wrapper(failure)(request, async () => Response.json(safety));
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Prohor-History-Saved")).toBe("no");
    expect(bartaAnswerSchema.parse(await response.json())).toMatchObject({ status: "abstained", reason: "urgent_care" });
  });
}
