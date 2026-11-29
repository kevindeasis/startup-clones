import { getDb } from "@/core/db";
import { listActivity } from "@/core/service";
import { PayRequestButton } from "../components/PayRequestButton";
import { Status } from "../components/Status";
import { usd, when } from "../lib";

export const dynamic = "force-dynamic";

export default function Activity() {
  const act = listActivity(getDb(), 100) as { balance_cents: number; payments: any[]; requests: any[] };
  return (
    <div>
      <h1>Activity</h1>
      <p className="mb-2 text-sm text-slate-500">Balance: <b data-testid="balance">{usd(act.balance_cents)}</b></p>
      <h2>Requests</h2>
      <div className="card divide-y divide-slate-100 text-sm">
        {act.requests.length === 0 && <p className="text-slate-400">No requests.</p>}
        {act.requests.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 py-1.5">
            <span className="w-28 text-xs text-slate-400">{when(r.created_at)}</span>
            <span className="flex-1">{r.assistant_name} asked <b>{r.contact_name}</b> for {usd(r.amount_cents)}{r.memo ? ` (${r.memo})` : ""}</span>
            <Status s={r.status} />
            {r.status === "open" && <PayRequestButton id={r.id} />}
          </div>
        ))}
      </div>
      <h2>Payments</h2>
      <div className="card divide-y divide-slate-100 text-sm">
        {act.payments.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 py-1.5">
            <span className="w-28 text-xs text-slate-400">{when(p.created_at)}</span>
            <span className="flex-1">#{p.id} {p.assistant_name} to <b>{p.contact_name ?? "?"}</b> {usd(p.amount_cents)}{p.memo ? ` for ${p.memo}` : ""}{p.denial_reason ? ` (${p.denial_reason})` : ""}</span>
            <Status s={p.status} />
            {p.claim_token && p.status === "claim_pending" && <a className="text-xs text-sky-700 underline" href={`/claim/${p.claim_token}`}>claim link</a>}
          </div>
        ))}
      </div>
    </div>
  );
}
