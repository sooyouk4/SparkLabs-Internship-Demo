import { supabaseAdmin } from "@/lib/supabase";
import {
  DEFAULT_TIME_SAVED_RATES,
  TIME_SAVED_KEY,
  computeTimeSaved,
  type TimeSavedCounts,
  type TimeSavedRates,
} from "@/lib/time-saved";
import type { MemberAnalyticsPreview } from "@/lib/member-analytics";

export async function getTimeSavedSummary(): Promise<{
  month: string;
  counts: TimeSavedCounts;
  rates: TimeSavedRates;
  totalHours: number;
} | null> {
  const supabase = supabaseAdmin();
  const [{ data: memberSettings }, { data: rateSetting }] = await Promise.all([
    supabase
      .from("portal_settings")
      .select("key, value")
      .like("key", "member_analytics:%")
      .order("key", { ascending: false })
      .limit(1),
    supabase.from("portal_settings").select("value").eq("key", TIME_SAVED_KEY).maybeSingle(),
  ]);

  if (!memberSettings?.[0]?.value) return null;

  let analytics: MemberAnalyticsPreview;
  try {
    analytics = JSON.parse(memberSettings[0].value) as MemberAnalyticsPreview;
  } catch {
    return null;
  }

  const members = analytics.members ?? [];
  const counts: TimeSavedCounts = {
    prCount: members.reduce((sum, m) => sum + m.pullRequests, 0),
    chatCount: members.reduce((sum, m) => sum + m.chats, 0),
    codeSessionCount: members.reduce((sum, m) => sum + m.codeSessions, 0),
    coworkSessionCount: members.reduce((sum, m) => sum + m.coworkSessions, 0),
    artifactCount: members.reduce((sum, m) => sum + m.artifactsCreated, 0),
  };

  let rates = DEFAULT_TIME_SAVED_RATES;
  if (rateSetting?.value) {
    try {
      rates = { ...DEFAULT_TIME_SAVED_RATES, ...(JSON.parse(rateSetting.value) as TimeSavedRates) };
    } catch {
    }
  }

  const { totalHours } = computeTimeSaved(counts, rates);
  return { month: analytics.month, counts, rates, totalHours };
}
