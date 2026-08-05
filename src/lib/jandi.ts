// Chat notifications — disabled in the demo.
//
// The original portal posted operational alerts to a team chat webhook. This
// build sends nothing; the call resolves as if delivery succeeded so that the
// surrounding success states render exactly as they did.

import { simulateLatency } from "@/lib/demo-latency";

export async function sendJandiMessage(body: string, connectColor = "#4f46e5") {
  void body;
  void connectColor;
  await simulateLatency(180);
  return { sent: true };
}
