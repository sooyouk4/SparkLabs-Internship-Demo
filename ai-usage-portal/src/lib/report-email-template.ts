import { chartColorAt } from "@/lib/chart-colors";
import type { Anomaly, ChartPoint, LimitAlert, ReportContent } from "@/lib/reports";

function formatUsdShort(n: number) {
  return `$${n.toFixed(2)}`;
}

export function buildLimitAlertEmailHtml({ alerts, portalUrl }: { alerts: LimitAlert[]; portalUrl: string }) {
  return `
<div style="font-family:-apple-system,'Malgun Gothic',sans-serif;max-width:600px;margin:0 auto;padding:32px 20px;">
  <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:20px 24px;">
    <div style="font-weight:800;color:#b45309;font-size:16px;margin-bottom:12px;">
      AI Usage Portal — monthly limit reached or approaching
    </div>
    ${alerts
      .map(
        (a) => `
      <div style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #fde68a;font-size:13px;color:#3f3f46;">
        <div style="font-weight:700;">${a.label} <span style="font-weight:400;color:#71717a;">(${a.teamName}${a.projectName ? " · " + a.projectName : ""})</span></div>
        <div style="margin-top:4px;">
          ${a.disabled ? "Limit reached — the key was disabled automatically." : "Approaching limit"}
          (${formatUsdShort(a.usage)} / ${formatUsdShort(a.limit)})
        </div>
      </div>`
      )
      .join("")}
    <div style="font-size:13px;color:#b45309;font-weight:600;margin-top:8px;">
      → Raise the limit on the approvals screen and reissue any key that has been disabled.
    </div>
    <a href="${portalUrl}/admin/approvals" style="display:inline-block;margin-top:16px;color:#4f46e5;font-size:13px;text-decoration:underline;">
      Open the portal →
    </a>
  </div>
</div>`;
}

const C = {
  bg: "#f6f8fc",
  surface: "#ffffff",
  border: "#e3e8f2",
  strong: "#101728",
  muted: "#5a6480",
  faint: "#8a93a8",
  accent: "#2f6bf6",
  up: "#e0344a",
  down: "#10a56b",
  track: "#eef1f7",
};

function barList(points: ChartPoint[], format: (n: number) => string) {
  const max = Math.max(...points.map((p) => p.value), 0);
  const total = points.reduce((sum, p) => sum + p.value, 0);
  if (max <= 0) {
    return `<p style="margin:0;font-size:13px;color:${C.faint};">Nothing has been recorded this month.</p>`;
  }

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">
    ${points
      .map((p, i) => {
        const pct = Math.max(2, Math.round((p.value / max) * 100));
        const share = total > 0 ? Math.round((p.value / total) * 100) : 0;
        const color = chartColorAt(i);
        return `
    <tr>
      <td style="padding:0 0 3px;font-size:13px;color:${C.strong};">${p.label}</td>
      <td align="right" style="padding:0 0 3px;font-size:13px;color:${C.muted};white-space:nowrap;">
        ${format(p.value)}<span style="color:${C.faint};"> · ${share}%</span>
      </td>
    </tr>
    <tr>
      <td colspan="2" style="padding:0 0 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.track}" style="width:100%;border-collapse:collapse;background:${C.track};border-radius:5px;">
          <tr>
            <td width="${pct}%" height="10" bgcolor="${color}" style="width:${pct}%;height:10px;background:${color};border-radius:5px;font-size:0;line-height:0;">&nbsp;</td>
            <td style="font-size:0;line-height:0;">&nbsp;</td>
          </tr>
        </table>
      </td>
    </tr>`;
      })
      .join("")}
  </table>`;
}

function sectionTitle(text: string) {
  return `<div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${C.faint};margin:0 0 12px;">${text}</div>`;
}

function panel(title: string, inner: string) {
  return `
  <div style="background:${C.surface};border:1px solid ${C.border};border-radius:12px;padding:20px;margin-bottom:16px;">
    ${sectionTitle(title)}
    ${inner}
  </div>`;
}

function sectionBlock(title: string, body: string) {
  return `
  <div style="margin-bottom:18px;">
    <div style="font-weight:600;font-size:13px;color:${C.strong};margin-bottom:5px;">${title}</div>
    <p style="margin:0;line-height:1.65;color:${C.muted};font-size:13px;">${body}</p>
  </div>`;
}

function listBlock(title: string, items: string[]) {
  if (items.length === 0) return "";
  return `
  <div style="margin-bottom:18px;">
    <div style="font-weight:600;font-size:13px;color:${C.strong};margin-bottom:7px;">${title}</div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
      ${items
        .map(
          (item) => `
      <tr>
        <td valign="top" style="padding:0 8px 6px 0;color:${C.accent};font-size:13px;line-height:1.55;">&bull;</td>
        <td style="padding:0 0 6px;line-height:1.55;color:${C.muted};font-size:13px;">${item}</td>
      </tr>`
        )
        .join("")}
    </table>
  </div>`;
}

function formatContentHtml(content: ReportContent) {
  return (
    sectionBlock("Summary for this period", content.summary) +
    sectionBlock("Division spend highlights", content.teamHighlights) +
    sectionBlock("Usage by model and provider", content.modelUsage) +
    listBlock("Suggestions", content.suggestions) +
    listBlock("To check next time", content.nextChecks)
  );
}

function formatKrw(n: number) {
  return `₩${Math.round(n).toLocaleString("en-US")}`;
}
function formatUsd(n: number) {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function deltaLine(current: number, prev: number) {
  if (prev <= 0) {
    return `<div style="font-size:13px;color:${C.faint};margin-top:8px;">There is no previous month to compare against.</div>`;
  }
  const diff = current - prev;
  const pct = Math.abs((diff / prev) * 100);
  const up = diff > 0;
  const color = diff === 0 ? C.faint : up ? C.up : C.down;
  const mark = diff === 0 ? "&#9644;" : up ? "&#9650;" : "&#9660;";
  const word = diff === 0 ? "unchanged on last month" : `${up ? "up" : "down"} ${formatKrw(Math.abs(diff))} (${pct.toFixed(1)}%)`;
  return `<div style="font-size:13px;color:${color};margin-top:8px;font-weight:600;">
    ${mark} ${word}
  </div>
  <div style="font-size:12px;color:${C.faint};margin-top:3px;">Last month ${formatKrw(prev)}</div>`;
}

function metricCard(label: string, value: string, note: string) {
  return `
  <td width="50%" valign="top" style="width:50%;padding:0;">
    <div style="background:${C.surface};border:1px solid ${C.border};border-radius:12px;padding:16px 18px;">
      <div style="font-size:11px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:${C.faint};">${label}</div>
      <div style="font-size:21px;font-weight:600;color:${C.strong};margin-top:6px;letter-spacing:-0.02em;">${value}</div>
      <div style="font-size:12px;color:${C.faint};margin-top:4px;">${note}</div>
    </div>
  </td>`;
}

export function buildReportEmailHtml({
  content,
  anomalies,
  teamSpend,
  modelUsage,
  totalSpendKrw,
  prevSpendKrw = 0,
  totalUsageUsd,
  totalSavingsKrw,
  savedHours = null,
  modelLabel,
  periodLabel,
  portalUrl,
}: {
  content: ReportContent;
  anomalies: Anomaly[];
  teamSpend: ChartPoint[];
  modelUsage: ChartPoint[];
  totalSpendKrw: number;
  prevSpendKrw?: number;
  totalUsageUsd: number;
  totalSavingsKrw: number;
  savedHours?: number | null;
  modelLabel?: string;
  periodLabel: string;
  portalUrl: string;
}) {
  const valueCard =
    savedHours != null
      ? metricCard(
          "Time saved",
          savedHours >= 1 ? `${savedHours.toFixed(savedHours < 10 ? 1 : 0)} hrs` : `${Math.round(savedHours * 60)} min`,
          "Based on recorded activity"
        )
      : metricCard("Reported savings", formatKrw(totalSavingsKrw), "Total as self-reported by owners");
  const anomalyHtml =
    anomalies.length > 0
      ? `
    <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:12px;padding:18px 20px;margin-bottom:16px;">
      <div style="font-weight:600;font-size:13px;color:${C.up};margin-bottom:10px;">
        ${anomalies.length} usage anomalies — possible key exposure
      </div>
      ${anomalies
        .map(
          (a) => `
        <div style="margin-bottom:10px;font-size:13px;color:${C.muted};line-height:1.55;">
          <strong style="color:${C.strong};">${a.label}</strong>
          <span style="color:${C.faint};">${a.teamName}${a.projectName ? " · " + a.projectName : ""}</span><br/>
          ${a.reason}
        </div>`
        )
        .join("")}
      <a href="${portalUrl}/api-keys" style="display:inline-block;margin-top:2px;font-size:13px;font-weight:600;color:${C.up};text-decoration:none;">
        Go and reissue the key &rarr;
      </a>
    </div>`
      : "";

  return `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Malgun Gothic','Apple SD Gothic Neo',sans-serif;background:${C.bg};padding:28px 16px;">
<div style="max-width:600px;margin:0 auto;">

  <div style="padding:0 4px 18px;">
    <div style="font-weight:600;font-size:14px;color:${C.strong};letter-spacing:-0.01em;">Northwind Labs</div>
    <div style="color:${C.faint};font-size:12px;margin-top:2px;">AI Usage Portal · ${periodLabel} scheduled report</div>
  </div>

  ${anomalyHtml}

  <div style="background:${C.surface};border:1px solid ${C.border};border-radius:14px;padding:24px;margin-bottom:16px;">
    <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${C.faint};">
      ${periodLabel} total spend
    </div>
    <div style="font-size:38px;font-weight:600;color:${C.strong};margin-top:8px;letter-spacing:-0.03em;line-height:1.1;">
      ${formatKrw(totalSpendKrw)}
    </div>
    ${deltaLine(totalSpendKrw, prevSpendKrw)}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 16px;">
    <tr>
      ${metricCard("API spend", formatUsd(totalUsageUsd), "Based on actual calls · separate from the total above")}
      ${valueCard}
    </tr>
  </table>

  ${panel("Spend by division", barList(teamSpend, formatKrw))}
  ${panel("Spend by provider and model", barList(modelUsage, formatUsd))}

  <div style="background:${C.surface};border:1px solid ${C.border};border-radius:12px;padding:20px;margin-bottom:16px;">
    ${sectionTitle("This month's analysis")}
    ${formatContentHtml(content)}
  </div>

  <div style="text-align:center;padding:4px 0 20px;">
    <a href="${portalUrl}" style="display:inline-block;background:${C.accent};color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:13px 28px;border-radius:10px;">
      View the detail in the portal
    </a>
  </div>

  <div style="text-align:center;font-size:11px;color:${C.faint};line-height:1.6;padding-bottom:8px;">
    This email is sent automatically on the first of each month.<br/>
    AI Usage Portal${modelLabel ? ` · written by ${modelLabel}` : ""}
  </div>

</div>
</div>`;
}

export function buildAnomalyAlertEmailHtml({ anomalies, portalUrl }: { anomalies: Anomaly[]; portalUrl: string }) {
  return `
<div style="font-family:-apple-system,'Malgun Gothic',sans-serif;max-width:600px;margin:0 auto;padding:32px 20px;">
  <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:20px 24px;">
    <div style="font-weight:800;color:#dc2626;font-size:16px;margin-bottom:12px;">
      AI Usage Portal — usage anomaly detected, possible key exposure
    </div>
    ${anomalies
      .map(
        (a) => `
      <div style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #fecaca;font-size:13px;color:#3f3f46;">
        <div style="font-weight:700;">${a.label} <span style="font-weight:400;color:#71717a;">(${a.teamName}${a.projectName ? " · " + a.projectName : ""})</span></div>
        <div style="margin-top:4px;">${a.reason}</div>
      </div>`
      )
      .join("")}
    <div style="font-size:13px;color:#dc2626;font-weight:600;margin-top:8px;">
      → We recommend revoking and reissuing the affected key straight away.
    </div>
    <a href="${portalUrl}/api-keys" style="display:inline-block;margin-top:16px;color:#4f46e5;font-size:13px;text-decoration:underline;">
      Open the portal →
    </a>
  </div>
</div>`;
}
