import { getDb } from "@/core/db";
import { listApprovals } from "@/core/service";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ approvals: listApprovals(getDb()) });
}
