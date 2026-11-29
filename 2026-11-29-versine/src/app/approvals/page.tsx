import { getDb } from "@/core/db";
import { listApprovals } from "@/core/service";
import { ApprovalCard } from "../components/ApprovalCard";

export const dynamic = "force-dynamic";

export default function Approvals() {
  const cards = listApprovals(getDb());
  return (
    <div>
      <h1>Approvals</h1>
      <p className="mb-3 text-sm text-slate-500">Payments your assistants asked for. Nothing moves until you approve with your PIN (stand-in for a passkey; default 1234).</p>
      <div className="space-y-3">
        {cards.length === 0 && <p className="text-slate-400">No pending approvals.</p>}
        {cards.map((c) => <ApprovalCard key={c.key} id={c.key} assistant={c.assistant} items={c.items} total={c.total_cents} />)}
      </div>
    </div>
  );
}
