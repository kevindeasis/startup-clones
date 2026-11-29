import { getDb } from "@/core/db";
import { addContact, searchContacts } from "@/core/policy";
import { bad, body } from "../_util";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ contacts: searchContacts(getDb()) });
}

export async function POST(req: Request) {
  const b = await body(req);
  const name = String(b.name ?? "").trim();
  if (!name) return bad("name is required");
  return Response.json({ contact: addContact(getDb(), name, b.handle ? String(b.handle) : undefined) }, { status: 201 });
}
