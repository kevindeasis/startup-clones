import { getDb } from "@/core/db";
import { createAssistant, listAssistants } from "@/core/service";
import { bad, body } from "../_util";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ assistants: listAssistants(getDb()).map(({ token_hash, ...a }) => a) });
}

export async function POST(req: Request) {
  const b = await body(req);
  const name = String(b.name ?? "").trim();
  if (!name) return bad("name is required");
  const mode = b.mode === "auto" ? "auto" : "ask";
  const { assistant, token } = createAssistant(getDb(), name, mode, Number(b.auto_cap_cents ?? 0) || 0);
  const { token_hash, ...pub } = assistant;
  return Response.json({ assistant: pub, token }, { status: 201 });
}
