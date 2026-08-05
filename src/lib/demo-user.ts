// The single synthetic account this public demo runs as.
//
// There is no sign-in step: the portal opens directly into the authenticated
// experience with this profile already active.
export const DEMO_USER = {
  name: "Demo Administrator",
  email: "admin@example.test",
  role: "Administrator",
  department: "Operations",
} as const;

export type DemoSession = {
  user: { name: string; email: string; role: string; department: string };
};

export const DEMO_SESSION: DemoSession = { user: { ...DEMO_USER } };
