import { NextResponse } from "next/server";
import { detectAllAnomalies, detectLimitAlerts } from "@/lib/reports";
import { sendAnomalyAlerts, sendLimitAlerts } from "@/lib/send-report-email";

export async function GET() {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  try {
    const [anomalies, limitAlerts] = await Promise.all([detectAllAnomalies(), detectLimitAlerts()]);

    const [anomalyResult, limitResult] = await Promise.all([
      sendAnomalyAlerts(anomalies),
      sendLimitAlerts(limitAlerts),
    ]);

    return NextResponse.json({
      ok: true,
      anomalies: anomalies.length,
      limitAlerts: limitAlerts.length,
      anomalyResult,
      limitResult,
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
