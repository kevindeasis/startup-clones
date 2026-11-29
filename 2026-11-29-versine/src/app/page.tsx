import Link from "next/link";
import { getDb } from "@/core/db";
import { listActivity, listApprovals } from "@/core/service";
import { Status } from "./components/Status";
import { usd, when } from "./lib";

export const dynamic = "force-dynamic";

export default function Home() {
  const db = getDb();
  const act = listActivity(db, 8);
  const pending = listApprovals(db);
  return (
    <div>
      <h1>Wallet</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card"><div className="text-sm text-slate-500">Balance (mock USD)</div><div className="text-3xl font-semibold" data-testid="balance">{usd(act.balance_cents)}</div></div>
        <Link href="/approvals" className="card block hover:bg-slate-50"><div className="text-sm text-slate-500">Pending approvals</div><div className="text-3xl font-semibold">{pending.length}</div></Link>
      </div>
      <h2>Recent activity</h2>
      <div className="card divide-y divide-slate-100 text-sm">
        {act.payments.length === 0 && <p className="text-slate-400">Nothing yet. Connect an assistant or use Try it.</p>}
        {(act.payments as any[]).map((p) => (
          <div key={p.id} className="flex items-center gap-3 py-1.5">
            <span className="w-28 text-xs text-slate-400">{when(p.created_at)}</span>
            <span className="flex-1">{p.assistant_name} paid <b>{p.contact_name ?? "?"}</b> {usd(p.amount_cents)}{p.memo ? ` for ${p.memo}` : ""}</span>
            <Status s={p.status} />
          </div>
        ))}
      </div>
    </div>
  );
}
