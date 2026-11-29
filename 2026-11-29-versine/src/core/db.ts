import Database from "better-sqlite3";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type DB = Database.Database;

/** Fixed token for the seeded "Demo assistant" (local learning clone only). */
export const DEMO_TOKEN = "vsk_demo_local_token_do_not_use_in_prod";

export const clock = { now: () => Date.now() };

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(): string {
  return "vsk_" + randomBytes(24).toString("hex");
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, balance_cents INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS assistants (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'ask' CHECK (mode IN ('ask','auto')),
  auto_cap_cents INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, handle TEXT,
  is_member INTEGER NOT NULL DEFAULT 0, trusted INTEGER NOT NULL DEFAULT 0,
  trusted_weekly_cap_cents INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, assistant_id INTEGER, group_id TEXT, contact_id INTEGER,
  direction TEXT NOT NULL DEFAULT 'out', amount_cents INTEGER NOT NULL, memo TEXT, reason TEXT,
  status TEXT NOT NULL, denial_reason TEXT, idempotency_key TEXT, claim_token TEXT,
  created_at INTEGER NOT NULL, resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_payments_idem ON payments(assistant_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, assistant_id INTEGER, contact_id INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL, memo TEXT, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, assistant_id INTEGER NOT NULL, tool TEXT NOT NULL,
  outcome TEXT NOT NULL, detail TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA);
  seed(db);
  return db;
}

function seed(db: DB) {
  const run = db.transaction(() => {
    if (db.prepare("SELECT 1 FROM users WHERE id = 1").get()) return;
    const t = clock.now();
    db.prepare("INSERT INTO users (id, name, balance_cents, created_at) VALUES (1, 'You', 50000, ?)").run(t);
    const ins = db.prepare(
      "INSERT INTO contacts (name, handle, is_member, trusted, trusted_weekly_cap_cents, created_at) VALUES (?,?,?,?,?,?)",
    );
    ins.run("Maya", "@maya", 1, 1, 10000, t);
    ins.run("Sam", "@sam", 1, 0, null, t);
    ins.run("Alex", "@alex", 1, 0, null, t);
    ins.run("Jordan", "@jordan", 1, 0, null, t);
    ins.run("Chris", "@chris", 1, 0, null, t);
    db.prepare(
      "INSERT INTO assistants (name, token_hash, mode, auto_cap_cents, created_at) VALUES ('Demo assistant', ?, 'ask', 0, ?)",
    ).run(hashToken(DEMO_TOKEN), t);
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('new_recipient_ask', '1')").run();
  });
  run();
}

export function defaultDbPath(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.VERSINE_DB_PATH || "./data/versine.db");
}

const g = globalThis as unknown as { __versineDb?: DB };

export function getDb(): DB {
  if (!g.__versineDb) g.__versineDb = openDb(defaultDbPath());
  return g.__versineDb;
}

export function getSetting(db: DB, key: string, fallback = ""): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(db: DB, key: string, value: string) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export function approvalPin(db: DB): string {
  return process.env.VERSINE_APPROVAL_PIN || getSetting(db, "approval_pin", "1234");
}
