/**
 * One date format across the screens.
 *
 * The world here is the monthly close, so dates are written the way a billing
 * period is written: largest unit first, zero-padded, sortable by eye. The old
 * mix of "12/1/2026, 10:00:00 PM" next to "2026-12" made two rows of the same
 * table look like two different systems, and seconds were never the point.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** 2026-12-08 */
export function formatDate(value: string | number | Date): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 2026-12-08 22:10 — no seconds; nothing on these screens turns on them. */
export function formatDateTime(value: string | number | Date): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 2026-12 — the billing period, the signature detail of these screens. */
export function formatPeriod(value: string | number | Date): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
