import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { buildCriteria, getPreset, type PresetId } from "@/lib/presets";
import { parseCriteriaTables } from "@/lib/criteria-parse";
import { draftProfile, fillScoringBands, parseTrackRecordFile } from "@/lib/onboarding";
import { DEFAULT_SCORING } from "@/lib/tenant-scoring";
import { rescreenAll, updateTenant } from "@/lib/store";
import { requireScope } from "@/lib/workspace";

export const runtime = "nodejs";

/** Uploaded track-record sheets are a few hundred kilobytes at most. */
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/**
 * Onboarding.
 *
 * Saved step by step. Asking for everything at once means anyone who leaves to
 * find a file comes back to an empty form.
 */

/** PATCH — save whatever fields were sent. Also used by the settings screen. */
export async function PATCH(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const body = (await req.json()) as {
      name?: string;
      preset?: string;
      profileMd?: string;
      criteriaMd?: string;
    };

    const patch: Parameters<typeof updateTenant>[1] = {};
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.preset !== undefined) patch.preset = getPreset(body.preset).id as PresetId;
    if (body.profileMd !== undefined) patch.profileMd = body.profileMd;

    const warnings: string[] = [];
    if (body.criteriaMd !== undefined) {
      patch.criteriaMd = body.criteriaMd;
      // The document is the rubric, so the bands are re-read from it on save.
      // A table that cannot be parsed leaves the previous numbers in place, and
      // that has to be said — otherwise a rubric edit appears to have taken
      // effect when it has not.
      const parsed = parseCriteriaTables(body.criteriaMd, scope.tenant.scoring ?? DEFAULT_SCORING);
      patch.scoring = parsed.scoring;
      warnings.push(...parsed.warnings);
    }

    const tenant = await updateTenant(scope.tenant.id, patch);
    if (!tenant) return NextResponse.json({ error: "No such workspace" }, { status: 404 });

    // Re-screen so the change is visible immediately rather than at the next run.
    if (patch.criteriaMd !== undefined || patch.profileMd !== undefined) {
      await rescreenAll(scope.tenant.id);
    }

    return NextResponse.json({ tenant, warnings });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const action = new URL(req.url).searchParams.get("action");

  /* Step 2 — build the rubric from the stated ends of each scale. */
  if (action === "criteria") {
    try {
      const body = (await req.json()) as {
        preset?: string;
        ends?: Record<string, { best: string; worst: string }>;
        extraAvoid?: string;
      };
      const preset = getPreset(body.preset ?? scope.tenant.preset);
      const bands = fillScoringBands({
        ends: body.ends ?? {},
        fallback: {
          deadlineDays: DEFAULT_SCORING.deadlineDays,
          budgetUsd: DEFAULT_SCORING.budgetUsd,
          staffCount: DEFAULT_SCORING.staffCount,
        },
      });

      const scoring = {
        ...DEFAULT_SCORING,
        deadlineDays: bands.deadlineDays,
        budgetUsd: bands.budgetUsd,
        staffCount: bands.staffCount,
        extraAvoid: body.extraAvoid ?? "",
      };
      const criteriaMd = buildCriteria({
        companyName: scope.tenant.name,
        preset,
        scoring,
      });

      await updateTenant(scope.tenant.id, {
        preset: preset.id as PresetId,
        scoring,
        criteriaMd,
      });

      return NextResponse.json({
        criteriaMd,
        scoring,
        // Say which rows were not derived from what was typed, rather than
        // presenting defaults as if they had been chosen.
        filledFromDefaults: bands.filledFromDefaults,
      });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
  }

  /* Step 3 — assemble the profile from an uploaded track record. */
  if (action === "profile") {
    try {
      const form = await req.formData();
      const description = String(form.get("description") ?? "");
      const pasted = String(form.get("text") ?? "");
      const file = form.get("file");

      let sourceText = pasted;
      let note = pasted.trim() ? `Read ${pasted.split("\n").filter(Boolean).length} pasted rows` : "";

      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json({ error: "File is larger than 8 MB" }, { status: 400 });
        }
        const parsed = await parseTrackRecordFile(file.name, await file.arrayBuffer());
        sourceText = `${parsed.text}\n${pasted}`.trim();
        note = parsed.note;
      }

      if (!sourceText.trim()) {
        return NextResponse.json({ error: "Upload a file or paste a table" }, { status: 400 });
      }

      const draft = draftProfile({
        companyName: scope.tenant.name,
        sourceText,
        selfDescription: description,
      });
      await updateTenant(scope.tenant.id, { profileMd: draft.markdown });

      return NextResponse.json({
        profileMd: draft.markdown,
        note,
        projectCount: draft.projectCount,
        unreadable: draft.unreadable,
      });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }

  /* Step 4 — mark setup complete and screen with the new settings. */
  if (action === "complete") {
    const tenant = await updateTenant(scope.tenant.id, {
      status: "active",
      onboardedAt: new Date().toISOString(),
    });
    await rescreenAll(scope.tenant.id);
    return NextResponse.json({ tenant });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}

/** A blank track-record template, with the columns that change the score. */
export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("action") !== "sample") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Track record");
  ws.addRow(["Buying authority", "Engagement", "Type", "Year", "Contract value", "Role", "Key outcome"]);
  ws.addRow([
    "Meridian Enterprise Agency",
    "National Founder Accelerator, Cohort 7",
    "Acceleration",
    "2026",
    780000,
    "Lead",
    "24 companies completed",
  ]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => {
    c.width = 30;
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="track-record-template.xlsx"',
    },
  });
}
