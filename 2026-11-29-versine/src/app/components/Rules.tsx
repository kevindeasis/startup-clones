"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { usd } from "../lib";

async function send(url: string, method: string, data: unknown) {
  await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
}

export function AssistantRow({ a }: { a: { id: number; name: string; mode: "ask" | "auto"; auto_cap_cents: number; revoked_at: number | null } }) {
  const router = useRouter();
  const [cap, setCap] = useState(String(a.auto_cap_cents / 100));
  const upd = async (d: object) => { await send(`/api/assistants/${a.id}`, "POST", d); router.refresh(); };
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 py-2 text-sm last:border-0">
      <b className="w-40">{a.name}</b>
      {a.revoked_at ? <span className="badge bg-slate-200">revoked</span> : (
        <>
          <select className="input" value={a.mode} onChange={(e) => upd({ mode: e.target.value })}>
            <option value="ask">ask (approve every payment)</option>
            <option value="auto">auto (under cap)</option>
          </select>
          <label className="flex items-center gap-1 text-slate-600">cap $
            <input className="input w-20" value={cap} onChange={(e) => setCap(e.target.value)} />
            <button className="btn-ghost" onClick={() => upd({ auto_cap_cents: Math.round(parseFloat(cap || "0") * 100) })}>Save</button>
          </label>
          <button className="btn-ghost ml-auto" onClick={() => confirm(`Revoke ${a.name}?`) && upd({ revoke: true })}>Revoke</button>
        </>
      )}
    </div>
  );
}

export function ContactRow({ c, spent }: { c: { id: number; name: string; handle: string | null; is_member: number; trusted: number; trusted_weekly_cap_cents: number | null }; spent: number }) {
  const router = useRouter();
  const [cap, setCap] = useState(c.trusted_weekly_cap_cents == null ? "" : String(c.trusted_weekly_cap_cents / 100));
  const upd = async (d: object) => { await send(`/api/contacts/${c.id}`, "PATCH", d); router.refresh(); };
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="w-40"><b>{c.name}</b> <span className="text-slate-400">{c.handle}</span></span>
      <span className="text-xs text-slate-500">{c.is_member ? "member" : "non-member"}</span>
      <label className="flex items-center gap-1"><input type="checkbox" checked={!!c.trusted} onChange={(e) => upd({ trusted: e.target.checked })} /> trusted</label>
      {!!c.trusted && (
        <label className="flex items-center gap-1 text-slate-600">weekly cap $
          <input className="input w-20" value={cap} placeholder="none" onChange={(e) => setCap(e.target.value)} />
          <button className="btn-ghost" onClick={() => upd({ trusted_weekly_cap_cents: cap === "" ? null : Math.round(parseFloat(cap) * 100) })}>Save</button>
          <span className="text-xs text-slate-400">used {usd(spent)} / 7d</span>
        </label>
      )}
    </div>
  );
}

export function NewRecipientToggle({ on }: { on: boolean }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={on} onChange={async (e) => { await send("/api/settings", "PATCH", { new_recipient_ask: e.target.checked }); router.refresh(); }} />
      Pay someone new: ask me first <span className="text-slate-400">(off = unknown recipients are denied)</span>
    </label>
  );
}
