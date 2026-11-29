import { getDb, getSetting, setSetting } from "@/core/db";
import { body } from "../_util";

export const dynamic = "force-dynamic";

const view = () => ({ new_recipient_ask: getSetting(getDb(), "new_recipient_ask", "1") === "1" });

export function GET() {
  return Response.json(view());
}

export async function PATCH(req: Request) {
  const b = await body(req);
  if (typeof b.new_recipient_ask === "boolean") setSetting(getDb(), "new_recipient_ask", b.new_recipient_ask ? "1" : "0");
  return Response.json(view());
}
