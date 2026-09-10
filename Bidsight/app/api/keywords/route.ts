import { NextResponse } from "next/server";
import {
  deleteKeyword,
  listKeywordsWithStats,
  setKeywordEnabled,
  upsertKeyword,
} from "@/lib/store";
import { currentScope, requireScope } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * Intake keywords.
 *
 * These used to live in source, which meant a request to add one waited on a
 * developer and a deploy — and there was no way to see what the list even was.
 * Editing them here changes what the next intake run collects.
 */
const MAX_TERM = 40;
const MAX_ALIASES = 20;

function parseAliases(raw: unknown): string[] {
  const text = typeof raw === "string" ? raw : "";
  return [
    ...new Set(
      text
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, MAX_ALIASES),
    ),
  ];
}

export async function GET() {
  const { tenant } = await currentScope();
  try {
    return NextResponse.json({ keywords: await listKeywordsWithStats(tenant.id) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const body = (await req.json()) as { term?: string; tier?: string; aliases?: string };
    const term = (body.term ?? "").trim();
    if (!term) return NextResponse.json({ error: "A keyword is required" }, { status: 400 });
    if (term.length > MAX_TERM) {
      return NextResponse.json({ error: `Keywords are limited to ${MAX_TERM} characters` }, { status: 400 });
    }

    await upsertKeyword(scope.tenant.id, {
      term,
      tier: body.tier === "broad" ? "broad" : "strong",
      aliases: parseAliases(body.aliases),
    });
    return NextResponse.json({ keywords: await listKeywordsWithStats(scope.tenant.id) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const body = (await req.json()) as { term?: string; enabled?: boolean };
    if (!body.term || typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "term and enabled are required" }, { status: 400 });
    }
    const ok = await setKeywordEnabled(scope.tenant.id, body.term, body.enabled);
    if (!ok) return NextResponse.json({ error: "No such keyword" }, { status: 404 });
    return NextResponse.json({ keywords: await listKeywordsWithStats(scope.tenant.id) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const term = new URL(req.url).searchParams.get("term");
  if (!term) return NextResponse.json({ error: "term is required" }, { status: 400 });

  try {
    const ok = await deleteKeyword(scope.tenant.id, term);
    if (!ok) return NextResponse.json({ error: "No such keyword" }, { status: 404 });
    return NextResponse.json({ keywords: await listKeywordsWithStats(scope.tenant.id) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
