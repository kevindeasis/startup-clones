import { getDb } from "@/core/db";
import { listActivity } from "@/core/service";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const limit = Number(new URL(req.url).searchParams.get("limit") ?? 50) || 50;
  return Response.json(listActivity(getDb(), Math.min(limit, 200)));
}
