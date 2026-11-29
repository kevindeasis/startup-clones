import { getDb } from "@/core/db";
import { claimPayment } from "@/core/ledger";
import { usd } from "../../lib";

export const dynamic = "force-dynamic";

export default async function Claim({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = claimPayment(getDb(), token);
  return (
    <div>
      <h1>Claim payment</h1>
      {p ? (
        <div className="card">
          <p>{usd(p.amount_cents)} has been claimed to a simulated bank account. Status: <b>{p.status}</b>.</p>
          <p className="mt-1 text-xs text-slate-400">Demo only: no real payout happens.</p>
        </div>
      ) : <p className="text-red-600">This claim link is invalid.</p>}
    </div>
  );
}
