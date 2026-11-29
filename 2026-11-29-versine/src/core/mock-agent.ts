import { randomUUID } from "node:crypto";
import type { DB } from "./db";
import { runTool } from "./tools";
import type { Assistant } from "./types";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const toCents = (s: string) => Math.round(parseFloat(s) * 100);
const AMT = String.raw`\$?(\d+(?:\.\d{1,2})?)`;
const PAY = new RegExp(String.raw`\b(?:pay|send)\s+(.+?)\s+${AMT}(?:\s+(?:for|on)\s+(.+?))?\s*[.!?]*$`, "i");
const ASK = new RegExp(String.raw`\b(?:ask|request)\s+(.+?)\s+for\s+${AMT}(?:\s+(?:for|on)\s+(.+?))?\s*[.!?]*$`, "i");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function call(db: DB, a: Assistant, tool: string, args: Record<string, unknown>): any {
  const r = runTool(db, a, tool, args);
  if (!r.ok) throw new Error(r.error);
  return r.result;
}

/** Deterministic intent parser used when ANTHROPIC_API_KEY is unset. Never touches the network. */
export function mockReply(db: DB, assistant: Assistant, text: string): string {
  const t = text.trim();
  try {
    if (/\bbalance\b/i.test(t)) {
      const b = call(db, assistant, "get_balance", {});
      return `Your balance is ${money(b.balance_cents)} (${b.balance_cents} cents).`;
    }
    const ask = ASK.exec(t);
    if (ask) {
      const [, who, amt, memo] = ask;
      const cents = toCents(amt);
      const c = call(db, assistant, "find_contact", { query: who }).contact;
      const r = call(db, assistant, "ask_to_settle", { from: c?.name ?? who, amount_cents: cents, memo });
      return `Request #${r.request_id} created: asked ${c?.name ?? who} for ${money(cents)}${memo ? ` (${memo})` : ""}. Status: ${r.status}.`;
    }
    const pay = PAY.exec(t);
    if (pay) {
      const [, who, amt, memo] = pay;
      const cents = toCents(amt);
      if (cents <= 0) return "The amount must be greater than zero.";
      const found = call(db, assistant, "find_contact", { query: who }).contact;
      const p = call(db, assistant, "settle_up", {
        to: found?.name ?? who,
        amount_cents: cents,
        memo,
        reason: `User asked in chat: "${t}"`,
        idempotency_key: randomUUID(),
      });
      const name = p.to ?? who;
      switch (p.status) {
        case "sent":
          return `Sent ${money(cents)} to ${name}${memo ? ` for ${memo}` : ""}. Payment #${p.payment_id} is complete.`;
        case "claim_pending":
          return `Payment #${p.payment_id} of ${money(cents)} to ${name} is done; they are not a member, so they got a claim link: ${p.claim_url}`;
        case "approval_required":
          return `Payment #${p.payment_id} of ${money(cents)} to ${name} is waiting for your approval. Nothing has moved yet. Approve it on the Approvals page.${found ? "" : ` (${name} is a new contact.)`}`;
        case "denied":
          return `Payment #${p.payment_id} was denied: ${p.denial_reason}.`;
        default:
          return `Payment #${p.payment_id} status: ${p.status}.`;
      }
    }
    if (/\bstatus\b/i.test(t)) {
      const id = /(\d+)/.exec(t)?.[1];
      const row = id
        ? { id: Number(id) }
        : (db.prepare("SELECT id FROM payments WHERE assistant_id = ? ORDER BY id DESC LIMIT 1").get(assistant.id) as { id: number } | undefined);
      if (!row) return "No payments from this assistant yet.";
      const s = call(db, assistant, "get_status", { payment_id: row.id });
      return `Payment #${s.payment_id} to ${s.to} for ${money(s.amount_cents)}: ${s.status}${s.denial_reason ? ` (${s.denial_reason})` : ""}.`;
    }
  } catch (e) {
    return `Sorry, that failed: ${e instanceof Error ? e.message : String(e)}`;
  }
  return 'Mock mode understands: "Pay Maya $24 for dinner", "Ask Sam for $15 for tickets", "What\'s my balance?", "status". Set ANTHROPIC_API_KEY for the real agent.';
}
