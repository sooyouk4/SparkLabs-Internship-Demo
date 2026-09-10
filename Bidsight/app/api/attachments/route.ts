import { NextResponse } from "next/server";
import { addUploadedAttachment, getAttachments } from "@/lib/store";
import { requireScope } from "@/lib/workspace";

export const runtime = "nodejs";

/** Nothing sensible in a tender pack is bigger than this. */
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/** The formats with a real extractor behind them in this build. */
const SUPPORTED = ["pdf", "docx", "hwpx", "hwp", "xlsx", "xlsm", "odt", "ods", "zip", "txt", "csv"];

/** List a tender's attachments with their extraction state. */
export async function GET(req: Request) {
  const noticeId = new URL(req.url).searchParams.get("noticeId");
  if (!noticeId) return NextResponse.json({ error: "noticeId is required" }, { status: 400 });
  return NextResponse.json({ attachments: await getAttachments(noticeId) });
}

/**
 * Attach a document of your own and watch it go through the real extractor.
 *
 * This is the honest part of the document workflow: the file never leaves the
 * machine, the parser is the one the original system used, and whatever comes
 * back — including nothing — is what the screening engine then reads. The
 * tender is re-screened straight afterwards so the effect on the score is
 * visible.
 */
export async function POST(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const form = await req.formData();
    const noticeId = String(form.get("noticeId") ?? "");
    const file = form.get("file");

    if (!noticeId) return NextResponse.json({ error: "noticeId is required" }, { status: 400 });
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Choose a file" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File is larger than 15 MB" }, { status: 400 });
    }

    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    if (!SUPPORTED.includes(ext)) {
      return NextResponse.json(
        {
          error: `No extractor for .${ext} in this build. Supported: ${SUPPORTED.join(", ")}.`,
        },
        { status: 400 },
      );
    }

    const data = new Uint8Array(await file.arrayBuffer());
    const { result, rescreened } = await addUploadedAttachment(
      scope.tenant.id,
      noticeId,
      file.name,
      data,
    );

    return NextResponse.json({
      name: result.name,
      ext: result.ext,
      bytes: result.bytes,
      parsed: result.parsed,
      note: result.note,
      // Enough to see that something real came out, without shipping the
      // whole document back to the browser.
      preview: result.text.slice(0, 4_000),
      characters: result.text.length,
      rescreened,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
