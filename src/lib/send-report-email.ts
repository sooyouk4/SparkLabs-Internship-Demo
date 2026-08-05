import { sendEmail } from "@/lib/email";
import { getAdminNotifyEmails, getExecEmails } from "@/lib/admins";
import { buildReportEmailHtml, buildAnomalyAlertEmailHtml, buildLimitAlertEmailHtml } from "@/lib/report-email-template";
import { sendJandiMessage } from "@/lib/jandi";
import type { Anomaly, ChartPoint, LimitAlert, ReportContent } from "@/lib/reports";

// Executives plus the operational notify list. Delivery itself is simulated in
// this build — nothing is sent anywhere.
function getRecipients() {
  return [...new Set([...getExecEmails(), ...getAdminNotifyEmails()])];
}

function getPortalUrl() {
  return "http://localhost:3000";
}

export async function emailReportIfConfigured(params: {
  content: ReportContent;
  anomalies: Anomaly[];
  teamSpend: ChartPoint[];
  modelUsage: ChartPoint[];
  totalSpendKrw: number;
  prevSpendKrw?: number;
  totalUsageUsd: number;
  totalSavingsKrw: number;
  savedHours?: number | null;
  periodLabel: string;
  modelLabel?: string;
}) {
  const recipients = getRecipients();
  if (recipients.length === 0) return { sent: false };

  const html = buildReportEmailHtml({ ...params, portalUrl: getPortalUrl() });

  const tag = params.modelLabel ? ` · ${params.modelLabel}` : "";
  const subject =
    params.anomalies.length > 0
      ? `[AI Usage Portal] ${params.periodLabel} report${tag} — ${params.anomalies.length} usage anomalies`
      : `[AI Usage Portal] ${params.periodLabel} report${tag}`;
  await sendEmail({ to: recipients, subject, html });
  return { sent: true };
}

export async function sendAnomalyAlerts(anomalies: Anomaly[]) {
  if (anomalies.length === 0) return { jandiSent: false, emailSent: false };
  const portalUrl = getPortalUrl();

  let jandiSent = false;
  try {
    const jandiText =
      `🚨 Unusual API key usage detected — possible key exposure\n\n` +
      anomalies
        .map((a) => `• ${a.label} (${a.teamName}${a.projectName ? " · " + a.projectName : ""})\n  ${a.reason}`)
        .join("\n\n") +
      `\n\n→ Check and reissue the affected key now: ${portalUrl}/api-keys`;
    const result = await sendJandiMessage(jandiText, "#dc2626");
    jandiSent = result.sent;
  } catch {
  }

  let emailSent = false;
  const recipients = getRecipients();
  if (recipients.length > 0) {
    try {
      const html = buildAnomalyAlertEmailHtml({ anomalies, portalUrl });
      await sendEmail({
        to: recipients,
        subject: `[Urgent] AI Usage Portal — unusual API key usage detected`,
        html,
      });
      emailSent = true;
    } catch {
    }
  }

  return { jandiSent, emailSent };
}

export async function sendLimitAlerts(alerts: LimitAlert[]) {
  if (alerts.length === 0) return { jandiSent: false, emailSent: false };
  const portalUrl = getPortalUrl();

  let jandiSent = false;
  try {
    const jandiText =
      `⚠️ API keys at or approaching their monthly limit\n\n` +
      alerts
        .map(
          (a) =>
            `• ${a.label} (${a.teamName}${a.projectName ? " · " + a.projectName : ""})\n  ${
              a.disabled ? "🔴 Limit reached — disabled automatically" : "🟡 Approaching limit"
            } ($${a.usage.toFixed(2)} / $${a.limit.toFixed(2)})`
        )
        .join("\n\n") +
      `\n\n→ Raise the limit and reissue from the approvals screen: ${portalUrl}/admin/approvals`;
    const result = await sendJandiMessage(jandiText, "#b45309");
    jandiSent = result.sent;
  } catch {
  }

  let emailSent = false;
  const recipients = getRecipients();
  if (recipients.length > 0) {
    try {
      const html = buildLimitAlertEmailHtml({ alerts, portalUrl });
      await sendEmail({
        to: recipients,
        subject: `[AI Usage Portal] API keys at or approaching their monthly limit`,
        html,
      });
      emailSent = true;
    } catch {
    }
  }

  return { jandiSent, emailSent };
}
