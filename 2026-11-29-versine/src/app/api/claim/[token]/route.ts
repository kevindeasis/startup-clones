import { getDb } from "@/core/db";
import { claimPayment } from "@/core/ledger";
import { bad } from "../../_util";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const p = claimPayment(getDb(), token);
  return p ? Response.json({ payment_id: p.id, amount_cents: p.amount_cents, status: p.status }) : bad("invalid claim link", 404);
}
