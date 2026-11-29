# Versine clone: an agent wallet with an MCP server

> Independent learning clone. Not affiliated with, endorsed by, or built by Versine. No real money moves: the ledger is an in-process mock.

## The original company

[Versine](https://versine.com) (YC F26) pitches itself as "Venmo with an MCP": a consumer wallet (USDC on Base, self-custodial) that AI assistants such as ChatGPT, Claude and Gemini can operate through a hosted MCP server. You tell your assistant "Pay Maya $24 for dinner"; the assistant calls a `settle_up` tool and the payment either executes at once (trusted contact, within your caps) or becomes a pending approval you confirm with a passkey in the mobile app. Every payment carries an idempotency key, there are per-assistant and account-wide rate and amount limits, and assistants can never change their own permissions or the trusted list. Launch HN: https://news.ycombinator.com/item?id=50634426

## What this clone does

It implements the control plane and replaces the money rails with a mock ledger:

- MCP server with the 12 tools (`get_balance`, `get_permissions`, `list_contacts`, `find_contact`, `add_contact`, `settle_up`, `settle_up_group`, `get_status`, `ask_to_settle`, `cancel_request`, `list_activity`, `list_my_actions`) over Streamable HTTP (port 8788, bearer token per assistant) and stdio.
- Policy engine: recipient resolution, idempotency (10-minute replay), balance check, account limits, per-assistant limits (1h/24h/7d), trusted contacts with a rolling weekly cap, `ask`/`auto` assistant modes, "pay someone new, ask first" rule, claim links for non-members.
- Dashboard (Next.js): Home, Approvals (approve/decline with a PIN, grouped cards for group payments), Rules (assistant modes and caps, trusted contacts, limits headroom), Activity (with "Pay" for open requests), Connect assistant (token shown once plus copy-paste MCP config), Try it (demo chat), claim page.
- Demo chat: Vercel AI SDK + Anthropic agent that calls the same tool functions; deterministic mock mode when no API key is set.

Skipped (as in the spec): real USDC/Base wallet, passkeys (a 4-digit PIN stands in), OAuth 2.1 (bearer tokens instead), KYC, on/off-ramps, mobile apps, scheduled payments, gifts/feedback tools, multi-user, push notifications, billing.

## Architecture

```
 Claude Desktop / Claude Code / any MCP client
        |  Streamable HTTP (Bearer vsk_...)        stdio (VERSINE_ASSISTANT_TOKEN)
        v                                                v
 src/mcp/http.ts  (port 8788)                     src/mcp/stdio.ts
        \________ src/mcp/tools.ts (12 tools) ________/
                          |
                src/core/tools.ts  (zod schemas + handlers + audit log)
                          |
        src/core/policy.ts (policy engine)  +  src/core/ledger.ts (mock ledger)
                          |
                 SQLite (better-sqlite3, WAL)  data/versine.db
                          ^
 Next.js dashboard + REST (port 3000) -- src/app/** (reads/writes the same file)
        /api/chat -> AI SDK streamText (or mock-agent.ts) -> same tool functions
```

Two processes share one SQLite file: the Next.js dashboard on 3000 and the MCP server on 8788. The schema is created and seeded on first open (balance $500.00; contacts Maya (trusted, $100/week cap), Sam, Alex, Jordan, Chris; one "Demo assistant" in `ask` mode).

Policy order for an outgoing payment: validate and resolve recipient, idempotency replay, balance, account limits (max $2,500 per payment; 50 / $5,000 per 24h; 200 / $15,000 per 7d), assistant limits (30 / $1,000 per hour; 100 / $2,500 per 24h; 300 / $7,500 per 7d), auto-approve decision (trusted within weekly cap, or `auto` mode under cap for an existing contact), then execute or hold for approval. Every tool call writes an audit row (`list_my_actions`). There are deliberately no tools to approve payments, change limits or mode, or mark contacts trusted.

## GitHub tools used

| Tool | Link | What it covers |
|---|---|---|
| Model Context Protocol TypeScript SDK (`@modelcontextprotocol/sdk` 1.32) | https://github.com/modelcontextprotocol/typescript-sdk | MCP server (`McpServer.registerTool`, `StreamableHTTPServerTransport`, `StdioServerTransport`) and the smoke-test `Client` |
| Next.js 16 | https://github.com/vercel/next.js | Dashboard (App Router, server components) and REST route handlers |
| Tailwind CSS v4 | https://github.com/tailwindlabs/tailwindcss | Styling |
| better-sqlite3 | https://github.com/WiseLibs/better-sqlite3 | Shared synchronous SQLite store (WAL) for both processes |
| zod 4 | https://github.com/colinhacks/zod | Tool input schemas shared by MCP tools and the chat agent |
| Vercel AI SDK (`ai`, `@ai-sdk/anthropic`, `@ai-sdk/react`) | https://github.com/vercel/ai | Demo chat: `streamText`, tools, `useChat` |
| Vitest | https://github.com/vitest-dev/vitest | Unit tests for policy engine and ledger |
| tsx | https://github.com/privatenumber/tsx | Runs the TypeScript MCP entrypoints and smoke script |

## Setup and run

Requires Node 22 and npm.

```bash
cd 2026-11-29-versine
npm install
cp .env.example .env        # optional; defaults work without it
npm run build
npm test                    # 18 vitest cases
npm run smoke               # MCP client over stdio against the seeded demo assistant
npm run start               # dashboard on http://localhost:3000   (or: npm run dev)
npm run mcp:http            # MCP server on http://localhost:8788/mcp  (second terminal)
```

Next.js does not load `.env` for the tsx processes; export variables in the shell (for example `set -a; source .env; set +a`) when you want non-default values for `mcp:http`.

Open http://localhost:3000. The seeded "Demo assistant" has the fixed local token `vsk_demo_local_token_do_not_use_in_prod` (local learning clone only). Create your own on "Connect assistant"; it is shown once.

### Add the MCP server to Claude Code (Streamable HTTP)

```bash
claude mcp add --transport http versine http://localhost:8788/mcp \
  --header "Authorization: Bearer vsk_demo_local_token_do_not_use_in_prod"
```

### Add it to Claude Desktop

Claude Desktop's config file takes stdio servers. Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "versine": {
      "command": "npx",
      "args": ["tsx", "src/mcp/stdio.ts"],
      "cwd": "/ABSOLUTE/PATH/TO/2026-11-29-versine",
      "env": { "VERSINE_ASSISTANT_TOKEN": "vsk_...", "VERSINE_DB_PATH": "/ABSOLUTE/PATH/TO/2026-11-29-versine/data/versine.db" }
    }
  }
}
```

For the Streamable HTTP endpoint from clients that support remote servers, use URL `http://localhost:8788/mcp` with header `Authorization: Bearer <token>` (the "Connect assistant" page prints both snippets with your token filled in). Claude Code can also use the same stdio entry: `claude mcp add versine -e VERSINE_ASSISTANT_TOKEN=vsk_... -- npx tsx src/mcp/stdio.ts`.

Then try: "Pay Maya $24 for dinner" (auto-sends, Maya is trusted under her cap) or "Pay Sam $30 for tickets" (waits on the Approvals page; PIN 1234).

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | unset | Enables the live demo chat. Unset means deterministic mock mode (a "Mock mode" badge is shown and the API is never called) |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Model for the live chat. Set e.g. `sonnet` or `haiku` family model IDs to trade quality for cost |
| `VERSINE_DB_PATH` | `./data/versine.db` | SQLite file shared by both processes (relative to the working directory) |
| `VERSINE_MCP_PORT` | `8788` | Port of the HTTP MCP server |
| `VERSINE_APPROVAL_PIN` | `1234` | PIN standing in for the passkey |
| `VERSINE_ASSISTANT_TOKEN` | unset | Token for the stdio entrypoint only |
| `VERSINE_DASHBOARD_URL` | `http://localhost:3000` | Extra: base URL used in `approval_url` and claim links returned by tools |

## Verified

`npm run build`, `npm test` (18 passing), `npm run smoke`, `npm run start` plus `npm run mcp:http`: pages return 200, the REST approval flow flips a pending payment to `sent` with a correct balance change across the two processes, and `/api/chat` in mock mode answers "Pay Maya $10 for coffee" and "What's my balance?". The live Anthropic path (`streamText` with tools) compiles but was not exercised because no API key was available.

## Known limitations

- Stateless HTTP MCP server, POST only: no server-initiated notifications or SSE streams.
- Idempotency index is non-unique and lookups ignore keys older than 10 minutes, so a key can be reused after expiry.
- A trusted contact with no weekly cap has no per-contact cap (account and assistant limits still apply).
- Group idempotency derives per-item keys as `<key>:<index>`.
- Claim links mark the payment claimed on GET; there is no real payout and no expiry.
- PIN is a shared secret in a JSON body, not WebAuthn; the dashboard has no login (single-user local app).
- Limits count pending approvals while they are pending and release them when declined.
- Runs on Next.js 16 and TypeScript 7 as installed; the live-model chat path is untested here.

## Next 3 things to build

1. OAuth 2.1 with dynamic client registration for the MCP server, so hosted assistants (ChatGPT, Claude.ai connectors) can connect instead of pasting bearer tokens.
2. Passkey (WebAuthn) approvals plus push notifications to replace the PIN.
3. Recurring/scheduled payments (`schedule_settle_up` family) and a real rail (testnet USDC on Base) behind the ledger interface.
