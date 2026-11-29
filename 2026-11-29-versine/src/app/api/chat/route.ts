import { anthropic } from "@ai-sdk/anthropic";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  tool,
  type UIMessage,
} from "ai";
import { randomUUID } from "node:crypto";
import { getDb } from "@/core/db";
import { mockReply } from "@/core/mock-agent";
import { runTool, TOOLS } from "@/core/tools";
import type { Assistant } from "@/core/types";

export const dynamic = "force-dynamic";

const SYSTEM = `You are a payments assistant connected to the user's wallet. Use tools for every balance, contact, payment or request question. Before paying, resolve the contact with find_contact. Always pass a fresh UUID idempotency_key for a new payment and reuse it only when retrying the same payment. Report the exact outcome (sent / waiting for the user's approval / denied and why). Never invent balances or statuses.`;

export function GET() {
  return Response.json({ mock: !process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5" });
}

export async function POST(req: Request) {
  const { messages } = (await req.json()) as { messages: UIMessage[] };
  const db = getDb();
  const assistant = db
    .prepare("SELECT * FROM assistants WHERE name = 'Demo assistant' AND revoked_at IS NULL")
    .get() as Assistant | undefined;
  if (!assistant) return Response.json({ error: "Demo assistant not found or revoked" }, { status: 400 });

  if (!process.env.ANTHROPIC_API_KEY) {
    // Mock mode: deterministic, never calls the Anthropic API.
    const last = [...messages].reverse().find((m) => m.role === "user");
    const text = (last?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join(" ");
    const reply = mockReply(db, assistant, text);
    const stream = createUIMessageStream({
      execute: ({ writer }) => {
        const id = randomUUID();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: reply });
        writer.write({ type: "text-end", id });
      },
    });
    return createUIMessageStreamResponse({ stream });
  }

  const tools = Object.fromEntries(
    TOOLS.map((def) => [
      def.name,
      tool({
        description: def.description,
        inputSchema: def.schema,
        execute: async (args: unknown) => {
          const r = runTool(db, assistant, def.name, args);
          return r.ok ? r.result : { error: r.error };
        },
      }),
    ]),
  );
  const result = streamText({
    model: anthropic(process.env.ANTHROPIC_MODEL || "claude-opus-5-5"),
    system: SYSTEM,
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: stepCountIs(6),
  });
  return result.toUIMessageStreamResponse();
}
