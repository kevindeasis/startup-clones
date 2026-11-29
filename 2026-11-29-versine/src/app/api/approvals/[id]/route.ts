import { getDb } from "@/core/db";
import { decide } from "@/core/service";
import { bad, body, pinOk } from "../../_util";

export const dynamic = "force-dynamic";

// id is a payment id (e.g. "2") or a group id (e.g. "grp_ab12...")
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await body(req);
  const db = getDb();
  if (b.decision !== "approve" && b.decision !== "decline") return bad("decision must be 'approve' or 'decline'");
  if (!pinOk(db, b.pin)) return bad("invalid PIN", 403);
  try {
    const payments = decide(db, id, b.decision);
    return Response.json({ payments });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "failed", 409);
  }
}
