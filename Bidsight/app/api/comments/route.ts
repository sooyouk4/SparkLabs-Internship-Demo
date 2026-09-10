import { NextResponse } from "next/server";
import { addComment, deleteComment, listComments } from "@/lib/store";
import { requireScope } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * Team comments.
 *
 * Where a person records why a tender looks right or wrong after reading the
 * screening rationale. The decision is one value for the whole team; this is
 * where the individual views accumulate, and it is what you need months later
 * to reconstruct why something was chosen.
 *
 * The author is taken from the current identity, never from the form — nobody
 * posts under someone else's name or anonymously.
 */
const STANCES = new Set(["good", "bad", "neutral"]);
const MAX_BODY = 2000;

export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("noticeIds") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const scope = await requireScope();
  const me = scope.ok ? scope.user.email : null;

  try {
    return NextResponse.json({ comments: await listComments(ids), me });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const body = (await req.json()) as { noticeId?: string; stance?: string; body?: string };
    const text = (body.body ?? "").trim();
    if (!body.noticeId || !text) {
      return NextResponse.json({ error: "noticeId and a comment body are required" }, { status: 400 });
    }
    if (text.length > MAX_BODY) {
      return NextResponse.json({ error: `Comments are limited to ${MAX_BODY} characters` }, { status: 400 });
    }
    const stance = STANCES.has(body.stance ?? "") ? body.stance! : "neutral";

    const comment = await addComment({
      noticeId: body.noticeId,
      author: scope.user.email,
      authorName: scope.user.name,
      stance,
      body: text,
    });
    return NextResponse.json({ comment });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  // Only your own comment. The check is here rather than in the UI, which only
  // hides the button.
  const ok = await deleteComment(id, scope.user.email);
  return ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not found, or not yours to delete" }, { status: 404 });
}
