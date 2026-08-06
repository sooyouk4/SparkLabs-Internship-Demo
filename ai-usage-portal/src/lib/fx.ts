import { supabaseAdmin } from "@/lib/supabase";
import { simulateLatency } from "@/lib/demo-latency";

// Reference exchange rate, used only where a division's spend has to be shown
// as a single figure — one division can pay for APIs in dollars and
// subscriptions in won at the same time.
//
// The scope is deliberately narrow: this is a display-only estimate. It is not
// applied to spend totals, month-over-month comparisons or reconciliation,
// which all stay in the currency actually billed so that a moving rate cannot
// change last month's number or shift a reconciliation baseline.

export const FX_MANUAL_RATE_KEY = "fx_manual_usd_krw";

export type FxRate = {
  rate: number;
  date: string | null;
  source: "naver" | "manual";
};

export type MaybeFxRate = FxRate | null;

export function describeFxRate(fx: MaybeFxRate): string {
  if (!fx) return "No reference rate available yet";
  const rate = fx.rate.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (fx.source === "manual") return `1 USD = ${rate} KRW (fixed by an administrator)`;
  return `1 USD = ${rate} KRW (reference rate, ${fx.date})`;
}

function parseRateText(v: unknown): number | null {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Reference rate lookup. The original portal scraped a public quote feed; this
// build returns a stable local value instead, drifting slightly day to day so
// the rate history on screen still looks alive.
export async function fetchNaverUsdKrw(): Promise<number | null> {
  await simulateLatency(260);
  const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000);
  return Number((1_338 + Math.sin(dayOfYear / 3) * 22).toFixed(2));
}

// Called on a schedule. A failure throws so that the caller reports an error
// rather than silently appearing to succeed — a rate that quietly stops
// updating for days is worse than a visible failure. Amounts in each currency
// remain fully visible even when no rate is available.
export async function syncUsdKrwRate(): Promise<{ date: string; rate: number }> {
  const rate = await fetchNaverUsdKrw();
  if (rate === null) throw new Error("Could not determine a reference exchange rate.");

  const today = new Date().toISOString().slice(0, 10);
  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("exchange_rates")
    .upsert(
      { rate_date: today, usd_krw: rate, source: "naver", fetched_at: new Date().toISOString() },
      { onConflict: "rate_date" }
    );
  if (error) throw new Error(error.message);

  return { date: today, rate };
}

// A fixed rate entered by an administrator takes precedence over the looked-up
// value, for organisations that publish their own internal reference rate.
// Leaving it blank falls back to the daily rate.
export async function getReferenceRate(): Promise<MaybeFxRate> {
  const supabase = supabaseAdmin();
  const [{ data: manual }, { data: rates }] = await Promise.all([
    supabase.from("portal_settings").select("value").eq("key", FX_MANUAL_RATE_KEY).maybeSingle(),
    supabase.from("exchange_rates").select("rate_date, usd_krw").order("rate_date", { ascending: false }).limit(1),
  ]);

  const manualRate = parseRateText(manual?.value);
  if (manualRate) return { rate: manualRate, date: null, source: "manual" };

  const row = rates?.[0];
  const auto = row ? parseRateText(row.usd_krw) : null;
  if (auto) return { rate: auto, date: row!.rate_date as string, source: "naver" };

  return null;
}
