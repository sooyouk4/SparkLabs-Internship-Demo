/**
 * Which workspace the current request is looking through.
 *
 * The original had a signed session cookie behind a login gate, and this module
 * re-checked the workspace in the database before any write. The public demo has
 * no accounts and no gate: everyone arrives as the operator.
 *
 * What survives is the part that mattered to the product — the operator can
 * look at the list **through a portfolio company's eyes**, because the job is
 * to spot a tender and hand it to whichever company it suits. That switch is a
 * plain unsigned cookie, which is all it ever needed to be: it selects a view,
 * it does not grant anything.
 */

import { cookies } from "next/headers";
import {
  DEFAULT_TENANT_ID,
  DEMO_USER,
  fallbackTenant,
  getTenant,
  type Tenant,
} from "@/lib/store";

export const VIEW_COOKIE = "bidsight_view";

export type Scope = {
  /** Always present in the demo — there is nothing to sign in to. */
  user: { email: string; name: string };
  tenant: Tenant;
  /** Setup is unfinished, so the dashboard would be empty. */
  needsOnboarding: boolean;
  /** The operator is currently looking through another workspace. */
  viewingAs: boolean;
  /** The operator's own workspace, whichever one is being viewed. */
  ownTenantId: string;
};

export async function currentScope(): Promise<Scope> {
  const raw = (await cookies()).get(VIEW_COOKIE)?.value?.trim();
  const viewId = raw && raw !== DEFAULT_TENANT_ID ? raw : null;

  const tenant = (viewId ? await getTenant(viewId) : null) ?? (await getTenant(DEFAULT_TENANT_ID));
  const resolved = tenant ?? fallbackTenant();

  return {
    user: DEMO_USER,
    tenant: resolved,
    // A workspace still in setup has no rubric, so its list would be empty.
    // The original only applied this to a workspace you belonged to, because
    // switching view was not supposed to bounce you out of the list. With no
    // login left, switching view is the only route to a workspace in setup, so
    // the check follows the workspace rather than how you arrived at it.
    needsOnboarding: resolved.status === "onboarding",
    viewingAs: Boolean(viewId) && resolved.id !== DEFAULT_TENANT_ID,
    ownTenantId: DEFAULT_TENANT_ID,
  };
}

/**
 * Guard for write paths. There is no authentication left to check, so this only
 * stops writes against a suspended workspace — which is a product rule, not a
 * security one.
 */
export async function requireScope(): Promise<
  { ok: true; user: typeof DEMO_USER; tenant: Tenant } | { ok: false; status: number; error: string }
> {
  const { user, tenant } = await currentScope();
  if (tenant.status === "suspended") {
    return { ok: false, status: 403, error: `${tenant.name} is suspended` };
  }
  return { ok: true, user, tenant };
}

/** The matching and admin screens belong to the operator. */
export async function requireOperator(): Promise<
  { ok: true; user: typeof DEMO_USER; tenant: Tenant } | { ok: false; status: number; error: string }
> {
  const scope = await requireScope();
  if (!scope.ok) return scope;
  if (scope.tenant.id !== DEFAULT_TENANT_ID) {
    return { ok: false, status: 403, error: "Only the operating workspace can do this" };
  }
  return scope;
}
