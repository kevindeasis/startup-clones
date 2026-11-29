import { randomUUID } from "node:crypto";
import { clock, getSetting, type DB } from "./db";
import { COUNTED, EXECUTED, executePayment, getBalance, getContact, getPayment, sumSince } from "./ledger";
import type { Assistant, Contact, Payment } from "./types";

const HOUR = 3_600_000, DAY = 24 * HOUR, WEEK = 7 * DAY, IDEM_WINDOW = 10 * 60_000;

export const ACCOUNT_LIMITS = {
  perPaymentCents: 250_000,
  day: { count: 50, cents: 500_000 },
  week: { count: 200, cents: 1_500_000 },
};
export const ASSISTANT_LIMITS = {
  hour: { count: 30, cents: 100_000 },
  day: { count: 100, cents: 250_000 },
  week: { count: 300, cents: 750_000 },
};

export type DenialReason =
  | "invalid_amount" | "unknown_recipient" | "insufficient_funds" | "account_limit" | "assistant_limit";

export interface PayInput {
  to: string | number;
  amount_cents: number;
  memo?: string;
  reason?: string;
  idempotency_key?: string;
  group_id?: string;
}

export function findContact(db: DB, query: string | number): Contact | undefined {
  const q = String(query).trim();
  if (!q) return undefined;
  const lc = q.toLowerCase();
  if (/^\d+$/.test(q)) {
    const byId = db.prepare("SELECT * FROM contacts WHERE id = ?").get(Number(q)) as Contact | undefined;
    if (byId) return byId;
  }
  const all = db.prepare("SELECT * FROM contacts ORDER BY id").all() as Contact[];
  const norm = (h: string | null) => (h ?? "").toLowerCase().replace(/^@/, "");
  return (
    all.find((c) => norm(c.handle) === lc.replace(/^@/, "")) ??
    all.find((c) => c.name.toLowerCase() === lc) ??
    all.find((c) => c.name.toLowerCase().startsWith(lc)) ??
    all.find((c) => c.name.toLowerCase().includes(lc))
  );
}

export function searchContacts(db: DB, query?: string): Contact[] {
  const all = db.prepare("SELECT * FROM contacts ORDER BY name").all() as Contact[];
  if (!query) return all;
  const lc = query.toLowerCase();
  return all.filter((c) => c.name.toLowerCase().includes(lc) || (c.handle ?? "").toLowerCase().includes(lc));
}

export function addContact(db: DB, name: string, handle?: string): Contact {
  const h = handle ?? "@" + name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const r = db
    .prepare("INSERT INTO contacts (name, handle, is_member, trusted, created_at) VALUES (?,?,0,0,?)")
    .run(name, h, clock.now());
  return getContact(db, Number(r.lastInsertRowid))!;
}

export interface WindowUsage {
  window: string; count: number; count_limit: number; count_remaining: number;
  cents: number; cents_limit: number; cents_remaining: number;
}

export function assistantUsage(db: DB, assistantId: number): WindowUsage[] {
  const now = clock.now();
  const rows: [string, number, { count: number; cents: number }][] = [
    ["1h", HOUR, ASSISTANT_LIMITS.hour], ["24h", DAY, ASSISTANT_LIMITS.day], ["7d", WEEK, ASSISTANT_LIMITS.week],
  ];
  return rows.map(([window, span, lim]) => {
    const u = sumSince(db, "AND assistant_id = ?", [assistantId], now - span);
    return mk(window, u, lim);
  });
}

export function accountUsage(db: DB): WindowUsage[] {
  const now = clock.now();
  const rows: [string, number, { count: number; cents: number }][] = [
    ["24h", DAY, ACCOUNT_LIMITS.day], ["7d", WEEK, ACCOUNT_LIMITS.week],
  ];
  return rows.map(([window, span, lim]) => mk(window, sumSince(db, "", [], now - span), lim));
}

function mk(window: string, u: { n: number; total: number }, lim: { count: number; cents: number }): WindowUsage {
  return {
    window, count: u.n, count_limit: lim.count, count_remaining: Math.max(0, lim.count - u.n),
    cents: u.total, cents_limit: lim.cents, cents_remaining: Math.max(0, lim.cents - u.total),
  };
}

export function trustedSpend7d(db: DB, contactId: number): number {
  return sumSince(db, "AND contact_id = ?", [contactId], clock.now() - WEEK, EXECUTED).total;
}

function insertPayment(
  db: DB, a: Assistant | null, contact: Contact | null, input: PayInput, status: string, denial: string | null,
): number {
  const r = db
    .prepare(
      `INSERT INTO payments (assistant_id, group_id, contact_id, direction, amount_cents, memo, reason, status,
        denial_reason, idempotency_key, created_at, resolved_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      a?.id ?? null, input.group_id ?? null, contact?.id ?? null, "out",
      Number.isFinite(input.amount_cents) ? Math.trunc(input.amount_cents) : 0,
      input.memo ?? null, input.reason ?? null, status, denial, input.idempotency_key ?? null, clock.now(),
      status === "denied" ? clock.now() : null,
    );
  return Number(r.lastInsertRowid);
}

export interface PayResult { payment: Payment; replayed: boolean }

/**
 * Outgoing payment through the policy engine (SPEC section 5).
 * `assistant` null means user-initiated (dashboard): no assistant limits, executes without approval.
 */
export function requestPayment(db: DB, assistant: Assistant | null, input: PayInput): PayResult {
  const run = db.transaction((): PayResult => {
    // 1. validate + resolve recipient (no contact is created until we know we proceed)
    const amountOk = Number.isInteger(input.amount_cents) && input.amount_cents > 0;
    const existing = amountOk ? findContact(db, input.to) : undefined;

    // 2. idempotency
    if (assistant && input.idempotency_key) {
      const prior = db
        .prepare("SELECT * FROM payments WHERE assistant_id = ? AND idempotency_key = ? AND created_at > ? ORDER BY id DESC LIMIT 1")
        .get(assistant.id, input.idempotency_key, clock.now() - IDEM_WINDOW) as Payment | undefined;
      if (prior) return { payment: prior, replayed: true };
    }

    const deny = (reason: DenialReason, c: Contact | null = existing ?? null): PayResult => {
      const id = insertPayment(db, assistant, c, input, "denied", reason);
      return { payment: getPayment(db, id)!, replayed: false };
    };
    if (!amountOk) return deny("invalid_amount", null);

    let contact = existing ?? null;
    let isNew = false;
    if (!contact) {
      if (getSetting(db, "new_recipient_ask", "1") !== "1") return deny("unknown_recipient", null);
      isNew = true;
    }

    // 3. balance
    if (input.amount_cents > getBalance(db)) return deny("insufficient_funds");

    // 4. account limits
    const now = clock.now();
    const d = sumSince(db, "", [], now - DAY), w = sumSince(db, "", [], now - WEEK);
    if (
      input.amount_cents > ACCOUNT_LIMITS.perPaymentCents ||
      d.n + 1 > ACCOUNT_LIMITS.day.count || d.total + input.amount_cents > ACCOUNT_LIMITS.day.cents ||
      w.n + 1 > ACCOUNT_LIMITS.week.count || w.total + input.amount_cents > ACCOUNT_LIMITS.week.cents
    ) return deny("account_limit");

    // 5. assistant limits
    if (assistant) {
      const checks: [number, { count: number; cents: number }][] = [
        [HOUR, ASSISTANT_LIMITS.hour], [DAY, ASSISTANT_LIMITS.day], [WEEK, ASSISTANT_LIMITS.week],
      ];
      for (const [span, lim] of checks) {
        const u = sumSince(db, "AND assistant_id = ?", [assistant.id], now - span);
        if (u.n + 1 > lim.count || u.total + input.amount_cents > lim.cents) return deny("assistant_limit");
      }
    }

    if (isNew) contact = addContact(db, String(input.to).trim());

    // 6. auto-approve decision
    let auto = assistant === null; // user-initiated needs no approval
    if (assistant && !isNew && contact) {
      if (contact.trusted) {
        const cap = contact.trusted_weekly_cap_cents;
        if (cap == null || trustedSpend7d(db, contact.id) + input.amount_cents <= cap) auto = true;
      }
      if (!auto && assistant.mode === "auto" && input.amount_cents <= assistant.auto_cap_cents) auto = true;
    }

    // 7. execute or hold for approval
    const id = insertPayment(db, assistant, contact, input, "approval_required", null);
    if (auto) executePayment(db, id);
    return { payment: getPayment(db, id)!, replayed: false };
  });
  return run.immediate();
}

export function newGroupId(): string {
  return "grp_" + randomUUID().replace(/-/g, "").slice(0, 12);
}

export function getAssistantById(db: DB, id: number): Assistant | null {
  return (db.prepare("SELECT * FROM assistants WHERE id = ?").get(id) as Assistant | undefined) ?? null;
}

export { COUNTED };
