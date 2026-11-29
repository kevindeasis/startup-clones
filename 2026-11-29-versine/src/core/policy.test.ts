import { beforeEach, describe, expect, it } from "vitest";
import { clock, openDb, setSetting, type DB } from "./db";
import { claimPayment, getBalance, getPayment } from "./ledger";
import { requestPayment } from "./policy";
import { createAssistant, decide, groupPay, listApprovals, payRequest, createRequest, updateAssistant, updateContact } from "./service";
import { runTool } from "./tools";
import type { Assistant } from "./types";

let db: DB;
let a: Assistant;
let n = 0;
const key = () => `k${++n}`;
const pay = (to: string, amount_cents: number, extra: object = {}) =>
  requestPayment(db, a, { to, amount_cents, idempotency_key: key(), ...extra });
const contactId = (name: string) => (db.prepare("SELECT id FROM contacts WHERE name=?").get(name) as { id: number }).id;

beforeEach(() => {
  clock.now = () => Date.now();
  db = openDb(":memory:");
  a = db.prepare("SELECT * FROM assistants WHERE id=1").get() as Assistant;
});

describe("policy engine", () => {
  it("auto-sends to a trusted contact within the weekly cap", () => {
    const { payment } = pay("Maya", 2400);
    expect(payment.status).toBe("sent");
    expect(getBalance(db)).toBe(47600);
  });

  it("requires approval when the trusted weekly cap would be exceeded", () => {
    expect(pay("Maya", 8000).payment.status).toBe("sent");
    const second = pay("Maya", 3000).payment;
    expect(second.status).toBe("approval_required");
    expect(getBalance(db)).toBe(42000);
  });

  it("auto mode executes under the cap and asks over it (existing contacts only)", () => {
    updateAssistant(db, a.id, { mode: "auto", auto_cap_cents: 2000 });
    a = db.prepare("SELECT * FROM assistants WHERE id=1").get() as Assistant;
    expect(pay("Sam", 1500).payment.status).toBe("sent");
    expect(pay("Sam", 2500).payment.status).toBe("approval_required");
  });

  it("ask mode holds payments to untrusted contacts", () => {
    expect(pay("Sam", 100).payment.status).toBe("approval_required");
    expect(getBalance(db)).toBe(50000);
  });

  it("new recipient always needs approval, even in auto mode, and creates a non-member contact", () => {
    updateAssistant(db, a.id, { mode: "auto", auto_cap_cents: 100000 });
    a = db.prepare("SELECT * FROM assistants WHERE id=1").get() as Assistant;
    const { payment } = pay("Zed", 100);
    expect(payment.status).toBe("approval_required");
    const c = db.prepare("SELECT * FROM contacts WHERE name='Zed'").get() as { is_member: number; trusted: number };
    expect(c.is_member).toBe(0);
    expect(c.trusted).toBe(0);
  });

  it("denies unknown recipients when new_recipient_ask is off", () => {
    setSetting(db, "new_recipient_ask", "0");
    const { payment } = pay("Zed", 100);
    expect(payment.status).toBe("denied");
    expect(payment.denial_reason).toBe("unknown_recipient");
  });

  it("denies insufficient funds", () => {
    const { payment } = pay("Maya", 50001);
    expect(payment.status).toBe("denied");
    expect(payment.denial_reason).toBe("insufficient_funds");
  });

  it("denies invalid amounts", () => {
    expect(pay("Maya", 0).payment.denial_reason).toBe("invalid_amount");
    expect(pay("Maya", 1.5).payment.denial_reason).toBe("invalid_amount");
  });

  it("enforces the assistant hourly count limit (30)", () => {
    db.prepare("UPDATE users SET balance_cents = 1000000 WHERE id=1").run();
    for (let i = 0; i < 30; i++) expect(pay("Sam", 1).payment.status).toBe("approval_required");
    const over = pay("Sam", 1).payment;
    expect(over.status).toBe("denied");
    expect(over.denial_reason).toBe("assistant_limit");
  });

  it("enforces the account per-payment limit", () => {
    db.prepare("UPDATE users SET balance_cents = 1000000 WHERE id=1").run();
    const p = pay("Sam", 250001).payment;
    expect(p.denial_reason).toBe("account_limit");
  });

  it("returns the same payment for an idempotency replay within 10 minutes, and a new one after", () => {
    const first = requestPayment(db, a, { to: "Maya", amount_cents: 2400, idempotency_key: "same" });
    const again = requestPayment(db, a, { to: "Maya", amount_cents: 2400, idempotency_key: "same" });
    expect(again.replayed).toBe(true);
    expect(again.payment.id).toBe(first.payment.id);
    expect(getBalance(db)).toBe(47600);
    const t = Date.now();
    clock.now = () => t + 11 * 60_000;
    const later = requestPayment(db, a, { to: "Maya", amount_cents: 100, idempotency_key: "same" });
    expect(later.payment.id).not.toBe(first.payment.id);
  });

  it("approve moves funds; decline does not", () => {
    const p1 = pay("Sam", 3000).payment;
    const p2 = pay("Sam", 1000).payment;
    decide(db, String(p1.id), "approve");
    decide(db, String(p2.id), "decline");
    expect(getPayment(db, p1.id)!.status).toBe("sent");
    expect(getPayment(db, p2.id)!.status).toBe("declined");
    expect(getBalance(db)).toBe(47000);
    expect(() => decide(db, String(p1.id), "approve")).toThrow();
  });

  it("approval fails with 'failed' if funds vanished meanwhile", () => {
    const p = pay("Sam", 3000).payment;
    db.prepare("UPDATE users SET balance_cents = 10 WHERE id=1").run();
    const [r] = decide(db, String(p.id), "approve");
    expect(r.status).toBe("failed");
  });

  it("group payments: sent ones execute, others share one approval card, approved together", () => {
    const { group_id, results } = groupPay(
      db, a,
      [{ to: "Maya", amount_cents: 1000 }, { to: "Sam", amount_cents: 2000 }, { to: "Alex", amount_cents: 3000 }],
      "grp-key",
    );
    expect(results.map((r) => r.status)).toEqual(["sent", "approval_required", "approval_required"]);
    const cards = listApprovals(db);
    expect(cards).toHaveLength(1);
    expect(cards[0].items).toHaveLength(2);
    decide(db, group_id, "approve");
    expect(getBalance(db)).toBe(50000 - 6000);
    expect(listApprovals(db)).toHaveLength(0);
  });

  it("claim link flow for non-members", () => {
    const p = pay("Zed", 500).payment;
    const [done] = decide(db, String(p.id), "approve");
    expect(done.status).toBe("claim_pending");
    expect(done.claim_token).toBeTruthy();
    expect(claimPayment(db, done.claim_token!)!.status).toBe("claimed");
    expect(getBalance(db)).toBe(49500);
  });

  it("revoked assistants cannot authenticate; trusted toggle works", () => {
    const { assistant, token } = createAssistant(db, "X");
    updateAssistant(db, assistant.id, { revoke: true });
    const row = db.prepare("SELECT revoked_at FROM assistants WHERE id=?").get(assistant.id) as { revoked_at: number | null };
    expect(row.revoked_at).not.toBeNull();
    expect(token.startsWith("vsk_")).toBe(true);
    updateContact(db, contactId("Sam"), { trusted: true, trusted_weekly_cap_cents: 5000 });
    expect(pay("Sam", 4000).payment.status).toBe("sent");
    expect(pay("Sam", 4000).payment.status).toBe("approval_required");
  });

  it("requests can be paid by the user from the dashboard", () => {
    const r = createRequest(db, a.id, "Alex", 1200, "lunch");
    const { request, payment } = payRequest(db, r.id);
    expect(request.status).toBe("paid");
    expect(payment.status).toBe("sent");
    expect(getBalance(db)).toBe(48800);
  });

  it("tools write audit rows and scope get_status to the calling assistant", () => {
    const res = runTool(db, a, "settle_up", { to: "Maya", amount_cents: 100, idempotency_key: "t1" });
    expect(res.ok).toBe(true);
    const other = createAssistant(db, "Other").assistant;
    const id = (res as { ok: true; result: { payment_id: number } }).result.payment_id;
    expect(runTool(db, other, "get_status", { payment_id: id }).ok).toBe(false);
    expect(runTool(db, a, "get_status", { payment_id: id }).ok).toBe(true);
    const bad = runTool(db, a, "settle_up", { to: "Maya", amount_cents: -5, idempotency_key: "t2" });
    expect(bad.ok).toBe(false);
    const rows = db.prepare("SELECT outcome FROM actions WHERE assistant_id=? ORDER BY id").all(a.id) as { outcome: string }[];
    expect(rows.map((r) => r.outcome)).toEqual(["allowed", "allowed", "refused"]);
  });
});
