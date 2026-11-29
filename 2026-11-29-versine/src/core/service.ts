import { clock, hashToken, newToken, type DB } from "./db";
import { approvePayment, declinePayment, getBalance, getContact, getPayment, resolveGroup } from "./ledger";
import { addContact, findContact, newGroupId, requestPayment } from "./policy";
import type { Assistant, Contact, Payment, RequestRow } from "./types";

export function authenticate(db: DB, token: string | undefined | null): Assistant | null {
  if (!token) return null;
  return (
    (db.prepare("SELECT * FROM assistants WHERE token_hash = ? AND revoked_at IS NULL").get(hashToken(token)) as Assistant | undefined) ??
    null
  );
}

export function createAssistant(db: DB, name: string, mode: "ask" | "auto" = "ask", autoCap = 0) {
  const token = newToken();
  const r = db
    .prepare("INSERT INTO assistants (name, token_hash, mode, auto_cap_cents, created_at) VALUES (?,?,?,?,?)")
    .run(name, hashToken(token), mode, Math.max(0, Math.trunc(autoCap)), clock.now());
  const assistant = db.prepare("SELECT * FROM assistants WHERE id = ?").get(Number(r.lastInsertRowid)) as Assistant;
  return { assistant, token };
}

export function updateAssistant(db: DB, id: number, patch: { mode?: "ask" | "auto"; auto_cap_cents?: number; revoke?: boolean }) {
  if (patch.mode) db.prepare("UPDATE assistants SET mode = ? WHERE id = ?").run(patch.mode, id);
  if (patch.auto_cap_cents != null) db.prepare("UPDATE assistants SET auto_cap_cents = ? WHERE id = ?").run(Math.max(0, Math.trunc(patch.auto_cap_cents)), id);
  if (patch.revoke) db.prepare("UPDATE assistants SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(clock.now(), id);
  return db.prepare("SELECT * FROM assistants WHERE id = ?").get(id) as Assistant | undefined;
}

export function listAssistants(db: DB): Assistant[] {
  return db.prepare("SELECT * FROM assistants ORDER BY id").all() as Assistant[];
}

export function updateContact(db: DB, id: number, patch: { trusted?: boolean; trusted_weekly_cap_cents?: number | null }) {
  if (patch.trusted != null) db.prepare("UPDATE contacts SET trusted = ? WHERE id = ?").run(patch.trusted ? 1 : 0, id);
  if (patch.trusted_weekly_cap_cents !== undefined)
    db.prepare("UPDATE contacts SET trusted_weekly_cap_cents = ? WHERE id = ?").run(patch.trusted_weekly_cap_cents, id);
  return getContact(db, id);
}

export function logAction(db: DB, assistantId: number, tool: string, outcome: string, detail: string) {
  db.prepare("INSERT INTO actions (assistant_id, tool, outcome, detail, created_at) VALUES (?,?,?,?,?)").run(
    assistantId, tool, outcome, detail.slice(0, 500), clock.now(),
  );
}

export function groupPay(
  db: DB, assistant: Assistant,
  items: { to: string | number; amount_cents: number; memo?: string }[], idempotencyKey: string,
) {
  const group_id = newGroupId();
  const results = items.map((it, i) => {
    const { payment } = requestPayment(db, assistant, {
      ...it, idempotency_key: `${idempotencyKey}:${i}`, group_id,
    });
    return payment;
  });
  return { group_id, results };
}

export function createRequest(db: DB, assistantId: number | null, from: string | number, amount: number, memo?: string): RequestRow {
  let c = findContact(db, from);
  if (!c) c = addContact(db, String(from).trim());
  const r = db
    .prepare("INSERT INTO requests (assistant_id, contact_id, amount_cents, memo, status, created_at) VALUES (?,?,?,?, 'open', ?)")
    .run(assistantId, c.id, amount, memo ?? null, clock.now());
  return db.prepare("SELECT * FROM requests WHERE id = ?").get(Number(r.lastInsertRowid)) as RequestRow;
}

export function cancelRequest(db: DB, id: number, assistantId: number | null): RequestRow {
  const r = db.prepare("SELECT * FROM requests WHERE id = ?").get(id) as RequestRow | undefined;
  if (!r || (assistantId != null && r.assistant_id !== assistantId)) throw new Error("request not found");
  if (r.status === "open") db.prepare("UPDATE requests SET status='cancelled' WHERE id = ?").run(id);
  return db.prepare("SELECT * FROM requests WHERE id = ?").get(id) as RequestRow;
}

/** User pays an open request from the dashboard (no assistant, no approval, still limits/balance). */
export function payRequest(db: DB, id: number): { request: RequestRow; payment: Payment } {
  const r = db.prepare("SELECT * FROM requests WHERE id = ?").get(id) as RequestRow | undefined;
  if (!r) throw new Error("request not found");
  if (r.status !== "open") throw new Error(`request is ${r.status}`);
  const c = getContact(db, r.contact_id)!;
  const { payment } = requestPayment(db, null, { to: c.id, amount_cents: r.amount_cents, memo: r.memo ?? undefined });
  if (payment.status === "sent" || payment.status === "claim_pending") {
    db.prepare("UPDATE requests SET status='paid' WHERE id = ?").run(id);
  }
  return { request: db.prepare("SELECT * FROM requests WHERE id = ?").get(id) as RequestRow, payment };
}

export function decide(db: DB, id: string, decision: "approve" | "decline"): Payment[] {
  if (id.startsWith("grp_")) return resolveGroup(db, id, decision);
  const n = Number(id);
  if (!Number.isInteger(n)) throw new Error("invalid id");
  return [decision === "approve" ? approvePayment(db, n) : declinePayment(db, n)];
}

export interface ApprovalCard {
  key: string; // payment id or group id
  group_id: string | null;
  assistant: string;
  total_cents: number;
  items: { payment_id: number; contact: string; amount_cents: number; memo: string | null; reason: string | null; is_new: boolean }[];
  created_at: number;
}

export function listApprovals(db: DB): ApprovalCard[] {
  const rows = db
    .prepare(
      `SELECT p.*, c.name AS contact_name, c.is_member AS is_member, COALESCE(a.name,'You') AS assistant_name
       FROM payments p LEFT JOIN contacts c ON c.id = p.contact_id LEFT JOIN assistants a ON a.id = p.assistant_id
       WHERE p.status = 'approval_required' ORDER BY p.id`,
    )
    .all() as (Payment & { contact_name: string; is_member: number; assistant_name: string })[];
  const cards = new Map<string, ApprovalCard>();
  for (const p of rows) {
    const key = p.group_id ?? String(p.id);
    let card = cards.get(key);
    if (!card) {
      card = { key, group_id: p.group_id, assistant: p.assistant_name, total_cents: 0, items: [], created_at: p.created_at };
      cards.set(key, card);
    }
    card.total_cents += p.amount_cents;
    card.items.push({
      payment_id: p.id, contact: p.contact_name, amount_cents: p.amount_cents, memo: p.memo, reason: p.reason,
      is_new: !p.is_member,
    });
  }
  return [...cards.values()].reverse();
}

export function listActivity(db: DB, limit = 50) {
  const payments = db
    .prepare(
      `SELECT p.*, c.name AS contact_name, COALESCE(a.name,'You') AS assistant_name FROM payments p
       LEFT JOIN contacts c ON c.id = p.contact_id LEFT JOIN assistants a ON a.id = p.assistant_id
       ORDER BY p.id DESC LIMIT ?`,
    )
    .all(limit);
  const requests = db
    .prepare(
      `SELECT r.*, c.name AS contact_name, COALESCE(a.name,'You') AS assistant_name FROM requests r
       JOIN contacts c ON c.id = r.contact_id LEFT JOIN assistants a ON a.id = r.assistant_id
       ORDER BY r.id DESC LIMIT ?`,
    )
    .all(limit);
  return { balance_cents: getBalance(db), payments, requests };
}

export { getPayment, getBalance };
export type { Contact };
