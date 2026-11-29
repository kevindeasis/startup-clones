import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEMO_TOKEN } from "../src/core/db";

// Use a throwaway DB so the smoke test is repeatable and never touches data/versine.db.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "versine-smoke-"));
const dbPath = path.join(dir, "smoke.db");

const transport = new StdioClientTransport({
  command: "npx",
  args: ["tsx", "src/mcp/stdio.ts"],
  env: { ...(process.env as Record<string, string>), VERSINE_ASSISTANT_TOKEN: DEMO_TOKEN, VERSINE_DB_PATH: dbPath },
  stderr: "inherit",
});
const client = new Client({ name: "versine-smoke", version: "0.0.1" });

function fail(msg: string): never {
  console.error("SMOKE FAIL: " + msg);
  process.exit(1);
}
async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text: string }[]; isError?: boolean };
  if (r.isError) fail(`${name} errored: ${r.content[0]?.text}`);
  return JSON.parse(r.content[0].text);
}

try {
  await client.connect(transport);
  const tools = (await client.listTools()).tools.map((t) => t.name);
  const expected = [
    "get_balance", "get_permissions", "list_contacts", "find_contact", "add_contact", "settle_up", "settle_up_group",
    "get_status", "ask_to_settle", "cancel_request", "list_activity", "list_my_actions",
  ];
  console.log("tools:", tools.join(", "));
  for (const t of expected) if (!tools.includes(t)) fail(`missing tool ${t}`);

  const bal = await call("get_balance");
  console.log("get_balance ->", bal.balance_cents);
  if (bal.balance_cents !== 50000) fail("balance != 50000");

  const key = randomUUID();
  const maya = await call("settle_up", { to: "Maya", amount_cents: 2400, memo: "dinner", idempotency_key: key });
  console.log("settle_up Maya 2400 ->", maya.status, "payment_id", maya.payment_id);
  if (maya.status !== "sent") fail("Maya payment not sent");

  const sam = await call("settle_up", { to: "Sam", amount_cents: 3000, memo: "tickets", idempotency_key: randomUUID() });
  console.log("settle_up Sam 3000 ->", sam.status, "payment_id", sam.payment_id);
  if (sam.status !== "approval_required") fail("Sam payment not approval_required");

  const replay = await call("settle_up", { to: "Maya", amount_cents: 2400, memo: "dinner", idempotency_key: key });
  console.log("replay Maya ->", replay.status, "payment_id", replay.payment_id);
  if (replay.payment_id !== maya.payment_id) fail("replay returned a different payment_id");

  console.log("SMOKE OK");
  await client.close();
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
