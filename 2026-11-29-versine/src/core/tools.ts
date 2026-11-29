import { z } from "zod";
import { randomUUID } from "node:crypto";
import { clock, type DB } from "./db";
import { getBalance, getContact, getPayment } from "./ledger";
import {
  accountUsage, addContact, assistantUsage, ASSISTANT_LIMITS, findContact, requestPayment, searchContacts, trustedSpend7d,
} from "./policy";
import { cancelRequest, createRequest, groupPay, logAction } from "./service";
import type { Assistant, Payment } from "./types";

export interface ToolCtx { db: DB; assistant: Assistant }

export interface ToolDef {
  name: string;
  description: string;
  schema: z.ZodObject<z.ZodRawShape>;
  handler: (ctx: ToolCtx, args: any) => unknown;
}

const NO_RETRY =
  "Never retry a payment with a new idempotency_key: if a call fails or times out, retry with the SAME key (repeats within 10 minutes return the first result).";
const OUTCOMES =
  "Outcomes: 'sent' = money moved; 'claim_pending' = recipient is not a member, a claim link was created; 'approval_required' = nothing moved yet, the user must approve in the dashboard; 'denied' = blocked (see denial_reason), do not retry.";

const dashboard = () => process.env.VERSINE_DASHBOARD_URL || "http://localhost:3000";

function publicPayment(db: DB, p: Payment) {
  const c = getContact(db, p.contact_id);
  return {
    payment_id: p.id,
    status: p.status,
    denial_reason: p.denial_reason ?? undefined,
    to: c?.name ?? null,
    amount_cents: p.amount_cents,
    memo: p.memo,
    group_id: p.group_id ?? undefined,
    approval_url: p.status === "approval_required" ? `${dashboard()}/approvals` : undefined,
    claim_url: p.claim_token ? `${dashboard()}/claim/${p.claim_token}` : undefined,
  };
}

const contactView = (c: { id: number; name: string; handle: string | null; is_member: number; trusted: number }) => ({
  id: c.id, name: c.name, handle: c.handle, is_member: !!c.is_member, trusted: !!c.trusted,
});

export const TOOLS: ToolDef[] = [
  {
    name: "get_balance",
    description: "Get the user's current wallet balance in cents (USD).",
    schema: z.object({}),
    handler: ({ db }) => ({ balance_cents: getBalance(db), currency: "USD", as_of: new Date(clock.now()).toISOString() }),
  },
  {
    name: "get_permissions",
    description:
      "Show this assistant's mode (ask = every payment needs approval; auto = payments at or under auto_cap_cents to existing contacts execute), remaining rate/amount headroom per window, and trusted contacts. You cannot change any of these.",
    schema: z.object({}),
    handler: ({ db, assistant }) => ({
      assistant: assistant.name,
      mode: assistant.mode,
      auto_cap_cents: assistant.auto_cap_cents,
      assistant_limits: ASSISTANT_LIMITS,
      assistant_headroom: assistantUsage(db, assistant.id),
      account_headroom: accountUsage(db),
      trusted_contacts: searchContacts(db)
        .filter((c) => c.trusted)
        .map((c) => ({
          name: c.name, weekly_cap_cents: c.trusted_weekly_cap_cents,
          remaining_this_week_cents: c.trusted_weekly_cap_cents == null ? null : Math.max(0, c.trusted_weekly_cap_cents - trustedSpend7d(db, c.id)),
        })),
    }),
  },
  {
    name: "list_contacts",
    description: "List the user's contacts, optionally filtered by a name/handle substring.",
    schema: z.object({ query: z.string().optional() }),
    handler: ({ db }, a: { query?: string }) => ({ contacts: searchContacts(db, a.query).map(contactView) }),
  },
  {
    name: "find_contact",
    description: "Find the best-matching contact by name, handle or id. Returns null if none. Resolve the contact before paying.",
    schema: z.object({ query: z.string().min(1) }),
    handler: ({ db }, a: { query: string }) => {
      const c = findContact(db, a.query);
      return { contact: c ? contactView(c) : null };
    },
  },
  {
    name: "add_contact",
    description: "Add a new (non-member, never trusted) contact. Payments to new contacts always need the user's approval.",
    schema: z.object({ name: z.string().min(1), handle: z.string().optional() }),
    handler: ({ db }, a: { name: string; handle?: string }) => ({ contact: contactView(addContact(db, a.name, a.handle)) }),
  },
  {
    name: "settle_up",
    description: `Pay a contact. ${OUTCOMES} Always include a fresh UUID idempotency_key for a new payment. ${NO_RETRY} You cannot approve payments yourself; tell the user to approve in the dashboard.`,
    schema: z.object({
      to: z.string().describe("Contact name, handle or id"),
      amount_cents: z.number().int().positive().describe("Amount in cents, e.g. 2400 for $24.00"),
      memo: z.string().optional(),
      reason: z.string().optional().describe("Why you are paying; shown to the user on the approval card"),
      idempotency_key: z.string().min(1),
    }),
    handler: ({ db, assistant }, a) => {
      const { payment, replayed } = requestPayment(db, assistant, a);
      return { ...publicPayment(db, payment), replayed: replayed || undefined };
    },
  },
  {
    name: "settle_up_group",
    description: `Pay up to 100 contacts at once. Payments needing approval are grouped under one approval card. ${OUTCOMES} ${NO_RETRY}`,
    schema: z.object({
      payments: z
        .array(z.object({ to: z.string(), amount_cents: z.number().int().positive(), memo: z.string().optional() }))
        .min(1).max(100),
      idempotency_key: z.string().min(1),
    }),
    handler: ({ db, assistant }, a) => {
      const { group_id, results } = groupPay(db, assistant, a.payments, a.idempotency_key);
      return { group_id, results: results.map((p) => publicPayment(db, p)) };
    },
  },
  {
    name: "get_status",
    description: "Get the current status of one of your payments (e.g. after approval_required) by payment_id.",
    schema: z.object({ payment_id: z.number().int() }),
    handler: ({ db, assistant }, a: { payment_id: number }) => {
      const p = getPayment(db, a.payment_id);
      if (!p || p.assistant_id !== assistant.id) throw new Error("payment not found");
      return publicPayment(db, p);
    },
  },
  {
    name: "ask_to_settle",
    description: "Request money from a contact. Creates an open request; it does not move funds.",
    schema: z.object({ from: z.string(), amount_cents: z.number().int().positive(), memo: z.string().optional() }),
    handler: ({ db, assistant }, a) => {
      const r = createRequest(db, assistant.id, a.from, a.amount_cents, a.memo);
      return { request_id: r.id, status: r.status };
    },
  },
  {
    name: "cancel_request",
    description: "Cancel one of your open money requests.",
    schema: z.object({ request_id: z.number().int() }),
    handler: ({ db, assistant }, a: { request_id: number }) => {
      const r = cancelRequest(db, a.request_id, assistant.id);
      return { request_id: r.id, status: r.status };
    },
  },
  {
    name: "list_activity",
    description: "List the most recent payments and requests on the user's account.",
    schema: z.object({ limit: z.number().int().min(1).max(100).optional() }),
    handler: ({ db }, a: { limit?: number }) => {
      const n = a.limit ?? 20;
      const payments = db.prepare("SELECT id FROM payments ORDER BY id DESC LIMIT ?").all(n) as { id: number }[];
      const requests = db.prepare("SELECT * FROM requests ORDER BY id DESC LIMIT ?").all(n);
      return { payments: payments.map((r) => publicPayment(db, getPayment(db, r.id)!)), requests };
    },
  },
  {
    name: "list_my_actions",
    description: "List this assistant's own audit log (every tool call and its outcome).",
    schema: z.object({ limit: z.number().int().min(1).max(100).optional() }),
    handler: ({ db, assistant }, a: { limit?: number }) => ({
      actions: db.prepare("SELECT tool, outcome, detail, created_at FROM actions WHERE assistant_id = ? ORDER BY id DESC LIMIT ?").all(assistant.id, a.limit ?? 20),
    }),
  },
];

export const TOOL_NAMES = TOOLS.map((t) => t.name);

function outcomeOf(tool: string, result: any): string {
  if (tool === "settle_up") {
    if (result.status === "approval_required") return "approval_required";
    if (result.status === "denied") return "denied";
  }
  if (tool === "settle_up_group") {
    const s = (result.results as { status: string }[]).map((r) => r.status);
    if (s.includes("approval_required")) return "approval_required";
    if (s.every((x) => x === "denied")) return "denied";
  }
  return "allowed";
}

/** Run a tool by name for an assistant: validates input, runs it, writes the audit row. */
export function runTool(db: DB, assistant: Assistant, name: string, rawArgs: unknown): { ok: true; result: unknown } | { ok: false; error: string } {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) return { ok: false, error: `unknown tool ${name}` };
  const parsed = def.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    logAction(db, assistant.id, name, "refused", parsed.error.message);
    return { ok: false, error: parsed.error.message };
  }
  try {
    const result = def.handler({ db, assistant }, parsed.data);
    logAction(db, assistant.id, name, outcomeOf(name, result), JSON.stringify(parsed.data));
    return { ok: true, result };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logAction(db, assistant.id, name, "refused", msg);
    return { ok: false, error: msg };
  }
}

export const newIdempotencyKey = () => randomUUID();
