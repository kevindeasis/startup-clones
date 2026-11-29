"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { usd } from "../lib";

interface Item { payment_id: number; contact: string; amount_cents: number; memo: string | null; reason: string | null; is_new: boolean }

export function ApprovalCard({ id, assistant, items, total }: { id: string; assistant: string; items: Item[]; total: number }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function decide(decision: "approve" | "decline") {
    setBusy(true); setErr("");
    const r = await fetch(`/api/approvals/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision, pin }) });
    setBusy(false);
    if (!r.ok) return setErr((await r.json()).error ?? "failed");
    router.refresh();
  }
  return (
    <div className="card">
      <div className="mb-2 flex items-baseline justify-between">
        <div className="text-sm text-slate-500"><b className="text-slate-800">{assistant}</b> wants to pay {items.length > 1 ? `${items.length} people` : ""}</div>
        <div className="text-lg font-semibold">{usd(total)}</div>
      </div>
      <ul className="mb-3 space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.payment_id}>
            <b>{i.contact}</b> {usd(i.amount_cents)}{i.memo ? ` for "${i.memo}"` : ""}
            {i.is_new && <span className="badge ml-2 bg-amber-100 text-amber-800">new recipient</span>}
            {i.reason && <div className="text-xs text-slate-500">Agent's reason: {i.reason}</div>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <input className="input w-24" placeholder="PIN" type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} />
        <button className="btn" disabled={busy} onClick={() => decide("approve")}>Approve</button>
        <button className="btn-ghost" disabled={busy} onClick={() => decide("decline")}>Decline</button>
        {err && <span className="text-sm text-red-600">{err}</span>}
      </div>
    </div>
  );
}
