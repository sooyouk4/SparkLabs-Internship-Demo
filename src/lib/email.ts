// Email delivery — disabled in the demo.
//
// Nothing is sent anywhere. The functions resolve successfully so that report
// generation, approval notifications and alert flows show the same confirmation
// states they always did.

import { simulateLatency } from "@/lib/demo-latency";

export async function sendEmail({
  to,
  subject,
  html,
}: {
  to: string[];
  subject: string;
  html: string;
}) {
  void to;
  void subject;
  void html;
  await simulateLatency(240);
  return { id: "demo-message" };
}

export async function sendEmailSafe(params: { to: string[]; subject: string; html: string }) {
  try {
    await sendEmail(params);
    return { sent: true as const };
  } catch (err) {
    return { sent: false as const, error: String(err instanceof Error ? err.message : err) };
  }
}
