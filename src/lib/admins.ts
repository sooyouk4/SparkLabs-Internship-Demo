import { DEMO_USER } from "@/lib/demo-user";

// Permission helpers.
//
// In the demo the single synthetic account holds both the operator and the
// executive role, so every menu group and every permission-gated screen is
// reachable. The function signatures are unchanged, which keeps the role
// badges, sidebar grouping and per-page guards behaving as they always did.

const ADMINS: string[] = [DEMO_USER.email];

export function getAdminEmails(): string[] {
  return ADMINS;
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return ADMINS.includes(email.toLowerCase());
}

// Executives can read spend, usage and reports but do not carry out approvals
// or key issuance, so operational menus are hidden from them.
export function getExecEmails(): string[] {
  return ADMINS;
}

export function isExecEmail(email?: string | null): boolean {
  if (!email) return false;
  return getExecEmails().includes(email.toLowerCase());
}

// Viewing spend and usage is granted to operators and executives alike;
// approving, issuing keys and changing settings still checks isAdminEmail.
export function canViewInsights(email?: string | null): boolean {
  return isAdminEmail(email) || isExecEmail(email);
}

// Recipients for operational notifications. In the demo these are only ever
// rendered on screen — nothing is sent anywhere.
export function getAdminNotifyEmails(): string[] {
  return ADMINS;
}
