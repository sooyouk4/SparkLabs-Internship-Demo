import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { DEFAULT_GUIDE } from "@/lib/guide-content";
import { fetchOpenRouterModelCatalog } from "@/lib/openrouter";
import { simulateLatency } from "@/lib/demo-latency";

// Quick answers.
//
// The original portal assembled the guide, the current free-credit balances and
// a live model price list into a system prompt and sent it to a hosted model.
// This build answers from exactly the same local material, matched by intent,
// so the panel behaves the same way without any outbound request. Because no
// model is called here, the panel says so and there is no key slot for one.

type Context = {
  guide: string;
  freeCreditsText: string;
  modelPriceText: string;
  cheapest: { id: string; promptPer1m: number; completionPer1m: number } | null;
};

async function buildContext(): Promise<Context> {
  const supabase = supabaseAdmin();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: guideRow }, { data: freeCredits }, modelCatalog] = await Promise.all([
    supabase.from("portal_settings").select("value").eq("key", "ai_tools_guide").maybeSingle(),
    supabase
      .from("free_credits")
      .select("provider, amount_usd, granted_on, expires_on, note")
      .or(`expires_on.is.null,expires_on.gte.${today}`),
    fetchOpenRouterModelCatalog().catch(() => []),
  ]);

  const guide = (guideRow?.value as string) ?? DEFAULT_GUIDE;

  const credits = freeCredits ?? [];
  const freeCreditsText =
    credits.length > 0
      ? credits
          .map(
            (c) =>
              `- ${c.provider}: $${Number(c.amount_usd).toLocaleString("en-US")}${
                c.expires_on ? ` (expires ${c.expires_on})` : ""
              }${c.note ? ` — ${c.note}` : ""}`
          )
          .join("\n")
      : "(no free or remaining credits are currently recorded)";

  const modelPriceText =
    modelCatalog.length > 0
      ? modelCatalog
          .slice(0, 60)
          .map((m) => `- ${m.id}: input $${m.promptPer1m.toFixed(2)}/1M, output $${m.completionPer1m.toFixed(2)}/1M`)
          .join("\n")
      : "(the model price list could not be loaded — check the provider dashboard for exact pricing)";

  const cheapest =
    [...modelCatalog].sort((a, b) => a.promptPer1m + a.completionPer1m - (b.promptPer1m + b.completionPer1m))[0] ??
    null;

  return { guide, freeCreditsText, modelPriceText, cheapest };
}

// Pulls the relevant section out of the guide so answers quote the real text
// rather than a paraphrase of it.
function guideSection(guide: string, heading: string): string | null {
  const start = guide.indexOf(`[${heading}`);
  if (start < 0) return null;
  const next = guide.indexOf("\n[", start + 1);
  return guide.slice(start, next < 0 ? undefined : next).trim();
}

function answer(question: string, ctx: Context): string {
  const q = question.toLowerCase();

  if (/free|credit|balance|remaining/.test(q)) {
    return `Here is what the portal currently has recorded:\n\n${ctx.freeCreditsText}\n\nCredits are recorded by Business Support, so anything not listed here has not been registered.`;
  }

  if (/cheap|cost|price|pricing|alternative|which model|what model|best model/.test(q)) {
    const suggestion = ctx.cheapest
      ? `\n\nFor high-volume, low-complexity work the cheapest option in the catalogue is ${ctx.cheapest.id} at $${ctx.cheapest.promptPer1m.toFixed(2)} per million input tokens.`
      : "";
    return `These are the models available through the proxy, priced per million tokens:\n\n${ctx.modelPriceText}${suggestion}\n\nPick the smallest model that handles your prompt reliably — the difference between tiers is usually far larger than any prompt optimisation.`;
  }

  if (/key|access|token|issue|request/.test(q)) {
    const section = guideSection(ctx.guide, "Getting started") ?? guideSection(ctx.guide, "OpenRouter");
    return section
      ? `${section}\n\nIf you cannot wait for approval, the "Emergency issue" option on the API Keys screen issues one straight away — you just have to record a reason.`
      : "Register your project under Projects, and once Business Support approves it you can copy the key from the API Keys screen.";
  }

  if (/how|use|start|guide|what can/.test(q)) {
    return `${guideSection(ctx.guide, "At a glance") ?? ctx.guide}\n\nAsk me about a specific tool and I will point you at the right part of the guide.`;
  }

  return `I can help with three things: how to get an API key, which model suits a piece of work and what it costs, and what free credits the company currently holds. Ask about any of those and I will answer from the portal's own data.\n\nThis is a demonstration build, so the assistant answers from the local guide and price list rather than a live model.`;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const history = Array.isArray(body?.messages) ? body.messages : [];

  try {
    const ctx = await buildContext();
    const lastUser = [...history].reverse().find((m: { role: string }) => m.role !== "assistant");
    await simulateLatency(700);
    return NextResponse.json({ reply: answer(String(lastUser?.content ?? ""), ctx) });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
