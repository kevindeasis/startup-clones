import { getDb } from "@/core/db";
import { updateContact } from "@/core/service";
import { bad, body } from "../../_util";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await body(req);
  const patch: { trusted?: boolean; trusted_weekly_cap_cents?: number | null } = {};
  if (typeof b.trusted === "boolean") patch.trusted = b.trusted;
  if (b.trusted_weekly_cap_cents !== undefined) patch.trusted_weekly_cap_cents = b.trusted_weekly_cap_cents === null ? null : Number(b.trusted_weekly_cap_cents);
  const c = updateContact(getDb(), Number(id), patch);
  return c ? Response.json({ contact: c }) : bad("not found", 404);
}
