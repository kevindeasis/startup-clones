import { randomBytes } from "node:crypto";
import { clock, type DB } from "./db";
import type { Contact, Payment } from "./types";

export const COUNTED = ["sent", "approval_required", "claim_pending", "claimed"] as const;
export const EXECUTED = ["sent", "claim_pending", "claimed"] as const;
const inList = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(",");

export function getBalance(db: DB): number {
  return (db.prepare("SELECT balance_cents FROM users WHERE id = 1").get() as { balance_cents: number }).balance_cents;
}

export function getPayment(db: DB, id: number): Payment | undefined {
  return db.prepare("SELECT * FROM payments WHERE id = ?").get(id) as Payment | undefined;
}

export function getContact(db: DB, id: number | null): Contact | undefined {
  if (id == null) return undefined;
  return db.prepare("SELECT * FROM contacts WHERE id = ?").get(id) as Contact | undefined;
}

export function claimUrl(token: string): string {
  return `/claim/${token}`;
}

/**
 * Move funds for a payment that has been cleared (auto-approved or user-approved).
 * Debits the balance and sets status sent (member) or claim_pending (non-member).
 * Returns the updated payment. Fails (status 'failed') if funds are no longer available.
 */
export function executePayment(db: DB, paymentId: number): Payment {
  const run = db.transaction((): Payment => {
    const p = getPayment(db, paymentId);
    if (!p) throw new Error(`payment ${paymentId} not found`);
    if (p.status !== "approval_required") return p;
    const contact = getContact(db, p.contact_id);
    const now = clock.now();
    if (p.amount_cents > getBalance(db)) {
      db.prepare("UPDATE payments SET status='failed', denial_reason='insufficient_funds', resolved_at=? WHERE id=?").run(now, p.id);
      return getPayment(db, p.id)!;
    }
    db.prepare("UPDATE users SET balance_cents = balance_cents - ? WHERE id = 1").run(p.amount_cents);
    if (contact?.is_member) {
      db.prepare("UPDATE payments SET status='sent', resolved_at=? WHERE id=?").run(now, p.id);
    } else {
      const token = randomBytes(16).toString("hex");
      db.prepare("UPDATE payments SET status='claim_pending', claim_token=?, resolved_at=? WHERE id=?").run(token, now, p.id);
    }
    return getPayment(db, p.id)!;
  });
  return run();
}

export function approvePayment(db: DB, paymentId: number): Payment {
  const p = getPayment(db, paymentId);
  if (!p) throw new Error("payment not found");
  if (p.status !== "approval_required") throw new Error(`payment is ${p.status}, not awaiting approval`);
  return executePayment(db, paymentId);
}

export function declinePayment(db: DB, paymentId: number): Payment {
  const p = getPayment(db, paymentId);
  if (!p) throw new Error("payment not found");
  if (p.status !== "approval_required") throw new Error(`payment is ${p.status}, not awaiting approval`);
  db.prepare("UPDATE payments SET status='declined', resolved_at=? WHERE id=?").run(clock.now(), paymentId);
  return getPayment(db, paymentId)!;
}

export function groupPaymentIds(db: DB, groupId: string): number[] {
  return (
    db.prepare("SELECT id FROM payments WHERE group_id = ? AND status = 'approval_required' ORDER BY id").all(groupId) as { id: number }[]
  ).map((r) => r.id);
}

export function resolveGroup(db: DB, groupId: string, decision: "approve" | "decline"): Payment[] {
  const ids = groupPaymentIds(db, groupId);
  if (ids.length === 0) throw new Error("no pending payments in group");
  return ids.map((id) => (decision === "approve" ? approvePayment(db, id) : declinePayment(db, id)));
}

export function claimPayment(db: DB, token: string): Payment | undefined {
  const p = db.prepare("SELECT * FROM payments WHERE claim_token = ?").get(token) as Payment | undefined;
  if (!p) return undefined;
  if (p.status === "claim_pending") {
    db.prepare("UPDATE payments SET status='claimed', resolved_at=? WHERE id=?").run(clock.now(), p.id);
  }
  return getPayment(db, p.id);
}

export function sumSince(db: DB, where: string, params: unknown[], sinceMs: number, statuses: readonly string[] = COUNTED) {
  return db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS total FROM payments
       WHERE direction='out' AND created_at > ? AND status IN (${inList(statuses)}) ${where}`,
    )
    .get(sinceMs, ...params) as { n: number; total: number };
}
