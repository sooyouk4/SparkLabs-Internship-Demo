import { NextResponse } from "next/server";
import { resetDemo } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Reset the demo.
 *
 * Everything lives in memory, so this throws the state away and rebuilds it
 * from the fixtures: decisions, notes, comments, uploads and hand-off records
 * all go, and the feed backlog is restored so the intake step can be walked
 * through again.
 */
export async function POST() {
  await resetDemo();
  return NextResponse.json({ ok: true });
}
