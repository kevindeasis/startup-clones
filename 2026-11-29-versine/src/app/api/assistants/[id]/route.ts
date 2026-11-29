import { getDb } from "@/core/db";
import { updateAssistant } from "@/core/service";
import { bad, body } from "../../_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await body(req);
  const patch: { mode?: "ask" | "auto"; auto_cap_cents?: number; revoke?: boolean } = {};
  if (b.mode === "ask" || b.mode === "auto") patch.mode = b.mode;
  if (b.auto_cap_cents != null) patch.auto_cap_cents = Number(b.auto_cap_cents);
  if (b.revoke) patch.revoke = true;
  const a = updateAssistant(getDb(), Number(id), patch);
  if (!a) return bad("not found", 404);
  const { token_hash, ...pub } = a;
  return Response.json({ assistant: pub });
}
