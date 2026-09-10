import { NextResponse } from "next/server";
import { listAudit } from "@/lib/store";

export const runtime = "nodejs";

/**
 * The trail for one tender: screening runs, reviewer decisions, overrides,
 * uploads and hand-offs, oldest first.
 *
 * This is what answers "why did we decide that" months later, once everyone has
 * forgotten. The decision alone does not.
 */
export async function GET(req: Request) {
  const noticeId = new URL(req.url).searchParams.get("noticeId");
  if (!noticeId) return NextResponse.json({ error: "noticeId is required" }, { status: 400 });
  return NextResponse.json({ entries: await listAudit(noticeId) });
}
