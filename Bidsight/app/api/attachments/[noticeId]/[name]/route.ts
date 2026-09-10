import { NextResponse } from "next/server";
import { mimeOf } from "@/lib/doc-gen";
import { getAttachmentBytes, getAttachments } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Serve one attachment.
 *
 * The demo generates these files locally, so downloading one gives you the same
 * bytes the extractor read. A simulated attachment has no bytes and returns 404
 * with an explanation rather than a plausible-looking file.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ noticeId: string; name: string }> },
) {
  const { noticeId, name } = await params;
  const id = decodeURIComponent(noticeId);
  const filename = decodeURIComponent(name);

  const hit = await getAttachmentBytes(id, filename);
  if (!hit) {
    const known = (await getAttachments(id)).find((a) => a.name === filename);
    return NextResponse.json(
      {
        error: known
          ? "This attachment has no file behind it — its extraction is simulated, not parsed."
          : "No such attachment",
      },
      { status: 404 },
    );
  }

  return new Response(new Uint8Array(hit.data), {
    headers: {
      "Content-Type": mimeOf(hit.ext),
      "Content-Disposition": `attachment; filename="${filename.replace(/"/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
