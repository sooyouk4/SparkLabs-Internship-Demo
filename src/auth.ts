// Session source for the demo build.
//
// The original portal authenticated through a company identity provider. This
// public demo has no sign-in step at all — `auth()` always resolves to the same
// synthetic administrator, so every screen, permission badge and role-gated
// route renders exactly as it did for a signed-in operator.
//
// The export shape is unchanged on purpose: every page and server action that
// previously awaited a session keeps working without modification.

import { DEMO_SESSION, type DemoSession } from "@/lib/demo-user";

export async function auth(): Promise<DemoSession> {
  return DEMO_SESSION;
}
