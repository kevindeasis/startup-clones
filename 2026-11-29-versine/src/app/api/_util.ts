import { approvalPin } from "@/core/db";
import type { DB } from "@/core/db";

export const bad = (msg: string, status = 400) => Response.json({ error: msg }, { status });
export const pinOk = (db: DB, pin: unknown) => String(pin ?? "") === approvalPin(db);
export async function body(req: Request): Promise<Record<string, any>> {
  try { return (await req.json()) ?? {}; } catch { return {}; }
}
