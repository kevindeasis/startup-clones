# BUILD_PROMPT.md — verbatim prompts sent to the Sonnet build subagent

## Round 1 — initial build prompt (Agent tool, subagent_type general-purpose, model sonnet)

```text
You are building a working clone of the YC F26 startup Versine ("Venmo with an MCP") inside the folder `/home/user/startup-clones/2026-11-29-versine/` (call it FOLDER). The repository is `/home/user/startup-clones`; FOLDER already contains SPEC.md, BUILD_PROMPT.md and BUILD_LOG.md — do not modify or delete those three files. The full build spec is reproduced at the end of this prompt; follow it exactly.

Instructions:
- Build the working end-to-end clone inside FOLDER exactly per the spec. Aim for a real, runnable app, not a stub. Use the specified open-source libraries (@modelcontextprotocol/sdk, Next.js 16, Tailwind v4, better-sqlite3, zod 4, ai + @ai-sdk/anthropic, vitest, tsx) instead of reinventing them. Node 22 and npm are installed. Verify library APIs against the installed package's README/types in node_modules when unsure (the MCP SDK 1.32 `McpServer.registerTool`, `StreamableHTTPServerTransport`, `StdioServerTransport`, and `Client` + `StdioClientTransport` for the smoke script; AI SDK 7 `streamText`, `tool`, `stepCountIs`, `toUIMessageStreamResponse`, `useChat` from `@ai-sdk/react`). If Next.js 16 causes an unfixable problem, Next.js 15 is acceptable — note it in the README.
- Read all API keys from environment variables and ship a `.env.example` (contents in spec §9). Never commit real secrets. The demo chat MUST run in deterministic mock mode when ANTHROPIC_API_KEY is unset and must never call the Anthropic API in that case. No API key is available in this environment, so verify in mock mode.
- Add a `.gitignore` in FOLDER covering node_modules, .next, out, dist, data/, *.db, *.db-wal, *.db-shm, .env, .env.local, coverage, *.log, .turbo.
- Verify it: `npm install`, `npm run build`, `npm test`, `npm run smoke`, then start the app (`npm run start` on port 3000 and `npm run mcp:http` on 8788) and confirm with curl that the pages return 200, that the approval REST flow works (acceptance check 4), and that `/api/chat` in mock mode answers "Pay Maya $10 for coffee" and "What's my balance?" (check 5). Fix errors before finishing. Do not claim something works unless you actually ran it. Stop every background server when done (kill the processes you started). Delete `data/versine.db*` at the end so the repo stays clean (the app recreates and reseeds on first open).
- Write a thorough `README.md` in FOLDER: what the original company does (with link to https://versine.com and the Launch HN https://news.ycombinator.com/item?id=50634426), what this clone does and what it skips, architecture summary (two processes: Next.js dashboard on 3000 + MCP server on 8788 sharing SQLite; policy engine), the GitHub tools used (table: name, link, what it covers), exact setup and run steps (including how to add the MCP server to Claude Desktop / Claude Code via Streamable HTTP and via stdio), environment variables, known limitations, and the next 3 things to build. State plainly that it is an independent learning clone not affiliated with Versine. Mention the model ID default `claude-opus-5-5` and that `sonnet`/`haiku` can be set via ANTHROPIC_MODEL.
- Do not modify anything outside FOLDER. Do not run `git add`, `git commit` or `git push`.
- Report back (in your final message): what was built (file tree summary), exactly which verification commands you ran and their results (paste the key output lines), anything that does not work or was changed from the spec, and your total input/output token usage as best you can tell.

===== SPEC.md (verbatim) =====
# SPEC — Versine clone ("agent wallet with an MCP")

Date: 2026-11-29. Original company: **Versine (YC F26)** — https://versine.com — Launch HN 2026-11-25: https://news.ycombinator.com/item?id=50634426

## 1. What the product does

Versine is "Venmo with an MCP": a consumer wallet (USDC on Base, self-custodial) that AI assistants
(ChatGPT, Claude, Gemini, any MCP client) can operate through a hosted MCP server
(`https://mcp.versine.com/`, Streamable HTTP + OAuth). A user says "Pay Maya $24 for dinner" to their
assistant; the assistant calls a `settle_up` tool; the payment either executes immediately (recipient is a
**trusted contact** and the amount is within the user's caps) or becomes a **pending approval** the user
confirms with a passkey in the Versine mobile app. Agents can also request money, pay groups, schedule
recurring payments, and pay non-members via claim links. Every payment carries an **idempotency key**
(repeat within 10 minutes returns the first result). Per-assistant and account-wide rate/amount **limits**
apply (e.g. per assistant: 30 payments or $1,000 per hour; 100 or $2,500 per 24h; 300 or $7,500 per 7 days).
Assistants can never change their own permissions, limits or the trusted list.

The clone implements the **control plane** (MCP server, policy engine, approvals, limits, ledger, dashboard)
and replaces the crypto/fiat rails with an **in-process mock ledger**. No real money moves.

## 2. Core user flows to implement (all five)

1. **Connect an assistant.** In the dashboard, the user creates an "assistant" (e.g. "Claude Desktop").
   The app issues a bearer token (`vsk_…`) and shows copy-paste MCP client config for (a) Streamable HTTP
   `http://localhost:8788/mcp` with `Authorization: Bearer <token>` and (b) stdio
   (`npx tsx src/mcp/stdio.ts` with env `VERSINE_ASSISTANT_TOKEN`). Each assistant has a mode:
   `ask` (every payment waits for approval) or `auto` with an auto-approve cap in cents (payments at or
   under the cap to **existing** contacts execute without approval).
2. **Agent pays someone.** The assistant calls `settle_up({ to, amount_cents, memo, idempotency_key })`.
   The policy engine returns one of: `sent` (executed), `approval_required` (pending, nothing moved),
   `denied` (limit exceeded / insufficient funds / unknown recipient and `new recipient → ask` rule off),
   or the cached result if the idempotency key was seen in the last 10 minutes.
3. **User approves or declines.** The dashboard "Approvals" page lists pending payments with the
   assistant that asked, recipient, amount, memo, and the agent's stated reason. Approve → ledger moves
   funds (or creates a claim link for a non-member); Decline → status `declined`. A 4-digit PIN
   (env `VERSINE_APPROVAL_PIN`, default `1234`) stands in for the passkey. The agent sees the new status
   via `get_status`.
4. **Agent requests money / pays a group.** `ask_to_settle({ from, amount_cents, memo })` creates a
   request visible to the counterparty (in the clone, the single user acts as both; the request shows in
   "Activity" with a "Pay" button that runs it through the same policy engine as an outgoing payment).
   `settle_up_group({ payments: [...] })` creates up to 100 payments at once; the ones that need approval
   are grouped under one approval card and approved/declined together.
5. **Rules & limits.** The dashboard "Rules" page lets the user: toggle each assistant between `ask`/`auto`
   and set its auto cap; mark contacts as **trusted** with a weekly (7-day rolling) cap in cents; toggle
   "Pay someone new → ask first" (on by default). Per-assistant and account-wide rolling-window limits
   (hour / 24h / 7d, count and amount) are enforced in the policy engine with the numbers above and shown
   on the page with remaining headroom.

A sixth, demo-only flow: **"Try it" chat** page where the user types "Pay Maya $24 for dinner" and a
built-in agent (Vercel AI SDK + Anthropic, or a deterministic mock when no key) calls the same tool
functions, so the whole loop can be demonstrated without an external MCP client.

## 3. Stack

- **Runtime:** Node 22, TypeScript (strict), single npm package in the clone folder, ESM.
- **Dashboard + REST:** Next.js 16 (App Router, `src/app`), Tailwind CSS v4, React 19. Server components
  + route handlers under `src/app/api/**`. No auth (single-user local app).
- **MCP server:** `@modelcontextprotocol/sdk` (1.32.x). Two entrypoints: `src/mcp/http.ts` (Streamable
  HTTP on port 8788 using Node `http` + `StreamableHTTPServerTransport`, bearer token per assistant,
  stateless mode is fine) and `src/mcp/stdio.ts` (`StdioServerTransport`, token from
  `VERSINE_ASSISTANT_TOKEN`). Both register the same tools from `src/mcp/tools.ts`.
- **Data:** SQLite via `better-sqlite3` (13.x) at `data/versine.db` (gitignored), schema created on first
  open by `src/core/db.ts` (plain SQL `CREATE TABLE IF NOT EXISTS`; no ORM needed). Both processes open the
  same file (WAL mode). Seed on first run: user balance $500.00, contacts Maya, Sam, Alex, Jordan, Chris
  (Maya trusted with $100/week cap), one assistant "Demo assistant" in `ask` mode.
- **Validation:** `zod` 4.x for tool input schemas (shared between MCP tools and the chat agent tools).
- **Demo agent:** `ai` (Vercel AI SDK 7.x) + `@ai-sdk/anthropic` (4.x). Model from `ANTHROPIC_MODEL`,
  default `claude-opus-5-5`. If `ANTHROPIC_API_KEY` is unset → **mock mode**: a deterministic intent parser
  (regex for "pay|send <name> $<amount> [for <memo>]", "balance", "ask|request <name> for $<amount>",
  "status") that calls the same core functions and replies in plain text. The UI must show a "Mock mode"
  badge when running without a key.
- **Tests:** `vitest` for the policy engine and ledger (`src/core/*.test.ts`).
- **Dev tooling:** `tsx` to run the MCP entrypoints, `concurrently` optional. Scripts: `dev` (Next),
  `build`, `start`, `mcp:http`, `mcp:stdio`, `test`, `smoke` (see §9).

## 4. Data model (SQLite)

- `users(id, name, balance_cents, created_at)` — exactly one row (id=1) in the clone.
- `assistants(id, name, token_hash, mode 'ask'|'auto', auto_cap_cents, created_at, revoked_at)`.
- `contacts(id, name, handle, is_member 0|1, trusted 0|1, trusted_weekly_cap_cents NULL, created_at)`.
- `payments(id, assistant_id NULL, group_id NULL, contact_id, direction 'out'|'in', amount_cents, memo,
  reason, status 'sent'|'approval_required'|'declined'|'denied'|'claim_pending'|'claimed'|'failed',
  denial_reason NULL, idempotency_key NULL, claim_token NULL, created_at, resolved_at NULL)`.
- `requests(id, assistant_id, contact_id, amount_cents, memo, status 'open'|'paid'|'cancelled', created_at)`.
- `actions(id, assistant_id, tool, outcome 'allowed'|'approval_required'|'denied'|'refused', detail, created_at)`
  — the audit log behind `list_my_actions`.
- `settings(key, value)` — `new_recipient_ask` ('1' default), `approval_pin`.
- Idempotency: `payments.idempotency_key` unique per assistant; lookup ignores rows older than 10 minutes.

## 5. Policy engine (`src/core/policy.ts`) — exact order of checks for an outgoing payment

1. Validate: amount_cents integer > 0; recipient resolves to a contact by id/handle/name (case-insensitive);
   if none and `new_recipient_ask` is on → create a non-member contact and force `approval_required`;
   if off → `denied: unknown_recipient`.
2. Idempotency: if `(assistant_id, idempotency_key)` exists and is < 10 min old → return that payment.
3. Balance: if `amount_cents > balance` → `denied: insufficient_funds`.
4. Account limits (all assistants, rolling windows): per payment ≤ 250_000 cents; 24h ≤ 50 payments /
   500_000 cents; 7d ≤ 200 payments / 1_500_000 cents. Exceed → `denied: account_limit`.
5. Assistant limits (rolling): 1h ≤ 30 payments / 100_000 cents; 24h ≤ 100 / 250_000; 7d ≤ 300 / 750_000.
   Exceed → `denied: assistant_limit`. Count only payments with status `sent`, `approval_required`, `claim_pending`, `claimed`.
6. Auto-approve decision: executes without approval **only if** (a) contact is trusted AND amount plus the
   contact's trusted spend in the last 7 days ≤ its weekly cap, OR (b) assistant mode is `auto` AND
   amount ≤ auto_cap AND contact is an existing contact (not newly created in step 1). Otherwise
   `approval_required`.
7. Execute (on auto or on user approval): debit user balance; if contact `is_member` → status `sent`; else
   status `claim_pending` with a random `claim_token` and a claim URL `/claim/<token>`; visiting it marks
   `claimed` (simulated bank payout).
8. Write an `actions` row for every tool call with the outcome.

Incoming requests paid from the dashboard go through steps 1–7 with `assistant_id = NULL` (user-initiated;
no assistant limits, no approval needed beyond the PIN).

## 6. MCP tools (names mirror Versine's real tool list)

All tools take/return JSON; descriptions must tell the model what each outcome means and to **never retry a
payment with a new idempotency key**. Implement exactly these 12:

| Tool | Input | Output |
|---|---|---|
| `get_balance` | — | `{ balance_cents, currency:'USD', as_of }` |
| `get_permissions` | — | assistant name, mode, auto_cap_cents, remaining headroom per window, trusted contacts summary |
| `list_contacts` | `{ query? }` | contacts (id, name, handle, is_member, trusted) |
| `find_contact` | `{ query }` | best match or null |
| `add_contact` | `{ name, handle? }` | created non-member contact (never trusted) |
| `settle_up` | `{ to, amount_cents, memo?, reason?, idempotency_key }` | `{ payment_id, status, denial_reason?, approval_url? }` |
| `settle_up_group` | `{ payments:[{to,amount_cents,memo?}], idempotency_key }` (≤100) | `{ group_id, results:[...] }` |
| `get_status` | `{ payment_id }` | the payment row (own assistant's payments only) |
| `ask_to_settle` | `{ from, amount_cents, memo? }` | `{ request_id, status:'open' }` |
| `cancel_request` | `{ request_id }` | `{ request_id, status:'cancelled' }` |
| `list_activity` | `{ limit? }` | last N payments/requests for the user |
| `list_my_actions` | `{ limit? }` | this assistant's audit rows |

There are deliberately **no** tools to approve payments, change limits/mode, or mark contacts trusted.

## 7. Screens (Next.js) and REST endpoints

Pages: `/` (Home: balance, pending approvals count, recent activity), `/approvals`, `/rules` (assistants +
contacts + new-recipient toggle), `/assistants/new` (shows token once + MCP config snippets), `/activity`,
`/try` (demo chat), `/claim/[token]`.

Route handlers (JSON): `GET/POST /api/assistants`, `POST /api/assistants/[id]` (mode/cap/revoke),
`GET/POST /api/contacts`, `PATCH /api/contacts/[id]` (trusted/cap), `GET /api/approvals`,
`POST /api/approvals/[id]` `{ decision:'approve'|'decline', pin }` (also accepts a group_id),
`GET /api/activity`, `POST /api/requests/[id]/pay` `{ pin }`, `GET/PATCH /api/settings`,
`POST /api/chat` (AI SDK `streamText` with tools, or mock), `GET /api/claim/[token]`.

The MCP HTTP server is a **separate process** (port 8788) sharing the SQLite file; the dashboard runs on 3000.

## 8. LLM pipeline (demo chat only)

System prompt: "You are a payments assistant connected to the user's wallet. Use tools for every balance,
contact, payment or request question. Before paying, resolve the contact with find_contact. Always pass a
fresh UUID idempotency_key for a new payment and reuse it only when retrying the same payment. Report the
exact outcome (sent / waiting for the user's approval / denied and why). Never invent balances or statuses."
Tools = the same zod schemas as the MCP tools, bound to the "Demo assistant" row. `maxSteps` 6. Mock mode
as described in §3. The clone must not call the API when the key is missing.

## 9. Environment variables (`.env.example`)

```
ANTHROPIC_API_KEY=            # optional; demo chat runs in mock mode without it
ANTHROPIC_MODEL=claude-opus-5-5
VERSINE_DB_PATH=./data/versine.db
VERSINE_MCP_PORT=8788
VERSINE_APPROVAL_PIN=1234
VERSINE_ASSISTANT_TOKEN=      # stdio MCP entrypoint only
```

## 10. Skip

Real USDC/Base wallet, passkeys/WebAuthn, OAuth 2.1 for the MCP server (bearer tokens instead), KYC,
on/off-ramps, mobile apps, scheduled/recurring payments (`schedule_settle_up` family), gifts/feedback tools,
multi-user accounts, push notifications, billing.

## 11. Acceptance checks (the build must pass all)

1. `npm install && npm run build` succeeds with zero TypeScript errors.
2. `npm test` passes with ≥ 12 vitest cases covering: trusted-contact auto-send within cap; trusted cap
   exceeded → approval_required; `auto` mode under/over cap; new recipient → approval_required; insufficient
   funds → denied; assistant hourly count limit → denied; idempotency replay returns same payment id;
   approve/decline transitions; group approval; claim link flow.
3. `npm run smoke` (a script using `@modelcontextprotocol/sdk` **client** over stdio against
   `src/mcp/stdio.ts` with the seeded demo token) prints: tool list containing all 12 names; `get_balance`
   = 50000; `settle_up` to Maya 2400 → `sent`; `settle_up` to Sam 3000 → `approval_required`; replay of the
   Maya call with the same idempotency key → same payment_id.
4. `npm run start` serves `/`, `/approvals`, `/rules`, `/try` with HTTP 200; `POST /api/approvals/<id>` with
   the PIN flips the Sam payment to `sent` and `/api/activity` reflects the new balance (47600 → 44600).
5. `/try` in mock mode: "Pay Maya $10 for coffee" → reply says sent; "What's my balance?" → correct cents.
6. `git status` inside the folder shows no `node_modules`, `.next`, `data/*.db*` or `.env` files.

===== end of SPEC.md =====
```
