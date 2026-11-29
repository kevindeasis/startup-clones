import { getDb } from "@/core/db";
import { payRequest } from "@/core/service";
import { bad, body, pinOk } from "../../../_util";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await body(req);
  const db = getDb();
  if (!pinOk(db, b.pin)) return bad("invalid PIN", 403);
  try {
    return Response.json(payRequest(db, Number(id)));
  } catch (e) {
    return bad(e instanceof Error ? e.message : "failed", 409);
  }
}
