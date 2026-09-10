import { NextResponse } from "next/server";
import { getPreset, type PresetId } from "@/lib/presets";
import { parseTenantList } from "@/lib/company-merge";
import {
  DEFAULT_TENANT_ID,
  createTenant,
  deleteTenant,
  getTenant,
  listTenants,
  slugify,
  updateTenant,
} from "@/lib/store";
import { requireOperator } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * Workspace management — where portfolio companies are registered.
 *
 * **Operating workspace only.** Portfolio companies must not be able to see or
 * create each other. Rather than build a permission model, the check is "is
 * this the operating workspace", which is the only distinction that exists.
 * The `/admin` page checks the same thing; hiding the menu alone would leave
 * the address open to anyone who knows it.
 */

export async function GET() {
  const scope = await requireOperator();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });
  return NextResponse.json({ tenants: await listTenants() });
}

export async function POST(req: Request) {
  const scope = await requireOperator();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const body = (await req.json().catch(() => ({}))) as {
    /** Register one company. */
    name?: string;
    id?: string;
    preset?: string;
    /** Or paste a list and register them together. */
    bulk?: string;
  };

  try {
    if (body.bulk?.trim()) {
      const rows = parseTenantList(body.bulk);
      const created: string[] = [];
      // Parsing is lenient, reporting is strict: a bad line is reported with
      // its line number instead of stopping the rest.
      const failed: { line: number; raw: string; error: string }[] = rows
        .filter((r) => r.error)
        .map((r) => ({ line: r.line, raw: r.raw, error: r.error! }));

      for (const r of rows.filter((x) => !x.error)) {
        try {
          await createTenant({ id: r.id, name: r.name, preset: r.preset });
          created.push(r.id);
        } catch (e) {
          failed.push({ line: r.line, raw: r.raw, error: (e as Error).message });
        }
      }
      return NextResponse.json({ created, failed, tenants: await listTenants() });
    }

    const name = (body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "A company name is required" }, { status: 400 });

    const id = (body.id ?? "").trim().toLowerCase() || slugify(name);
    if (!id) {
      return NextResponse.json(
        { error: "Could not derive an id from that name — give one explicitly" },
        { status: 400 },
      );
    }

    const tenant = await createTenant({
      id,
      name,
      preset: getPreset(body.preset).id as PresetId,
    });
    return NextResponse.json({ tenant, tenants: await listTenants() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const scope = await requireOperator();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      status?: "onboarding" | "active" | "suspended";
      preset?: string;
      sectors?: string[];
    };
    if (!body.id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    const patch: Parameters<typeof updateTenant>[1] = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.status !== undefined) patch.status = body.status;
    if (body.preset !== undefined) patch.preset = getPreset(body.preset).id as PresetId;
    if (body.sectors !== undefined) patch.sectors = body.sectors;

    const tenant = await updateTenant(body.id, patch);
    if (!tenant) return NextResponse.json({ error: "No such workspace" }, { status: 404 });
    return NextResponse.json({ tenant, tenants: await listTenants() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const scope = await requireOperator();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  if (id === DEFAULT_TENANT_ID) {
    return NextResponse.json({ error: "The operating workspace cannot be deleted" }, { status: 400 });
  }

  try {
    const existing = await getTenant(id);
    if (!existing) return NextResponse.json({ error: "No such workspace" }, { status: 404 });
    const { deleted } = await deleteTenant(id);
    return NextResponse.json({ ok: true, deleted, tenants: await listTenants() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
