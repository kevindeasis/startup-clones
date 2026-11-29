import { getDb, getSetting } from "@/core/db";
import { accountUsage, assistantUsage, searchContacts, trustedSpend7d, ACCOUNT_LIMITS, type WindowUsage } from "@/core/policy";
import { listAssistants } from "@/core/service";
import { AssistantRow, ContactRow, NewRecipientToggle } from "../components/Rules";
import { usd } from "../lib";

export const dynamic = "force-dynamic";

function Usage({ rows }: { rows: WindowUsage[] }) {
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-slate-400"><tr><th>Window</th><th>Payments</th><th>Amount</th><th>Headroom</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.window} className="border-t border-slate-100">
            <td className="py-1">{r.window}</td>
            <td>{r.count} / {r.count_limit}</td>
            <td>{usd(r.cents)} / {usd(r.cents_limit)}</td>
            <td>{r.count_remaining} payments, {usd(r.cents_remaining)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Rules() {
  const db = getDb();
  const assistants = listAssistants(db);
  const contacts = searchContacts(db);
  return (
    <div>
      <h1>Rules &amp; limits</h1>
      <div className="card"><NewRecipientToggle on={getSetting(db, "new_recipient_ask", "1") === "1"} /></div>
      <h2>Assistants</h2>
      <div className="card">{assistants.map((a) => <AssistantRow key={a.id} a={a} />)}</div>
      <h2>Contacts</h2>
      <div className="card">{contacts.map((c) => <ContactRow key={c.id} c={c} spent={trustedSpend7d(db, c.id)} />)}</div>
      <h2>Account-wide limits <span className="text-sm font-normal text-slate-400">(max {usd(ACCOUNT_LIMITS.perPaymentCents)} per payment)</span></h2>
      <div className="card"><Usage rows={accountUsage(db)} /></div>
      {assistants.filter((a) => !a.revoked_at).map((a) => (
        <div key={a.id}>
          <h2>{a.name} limits</h2>
          <div className="card"><Usage rows={assistantUsage(db, a.id)} /></div>
        </div>
      ))}
    </div>
  );
}
