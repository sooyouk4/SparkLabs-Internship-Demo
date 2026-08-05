import { supabaseAdmin } from "@/lib/supabase";

// A short advisory note shown to the approver before they decide.
//
// The original portal asked a language model for this. Here the same two
// observations are derived locally: whether the new project looks like one that
// was already approved, and whether its requested limit is out of line with
// what has been approved before. When neither applies, nothing is shown.

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "for", "from", "into", "with", "that", "this",
  "each", "its", "their", "them", "they", "it", "of", "to", "in", "on", "by",
  "is", "are", "was", "were", "be", "been", "as", "at", "so", "than", "then",
]);

function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3 && !STOP_WORDS.has(w))
  );
}

// Jaccard overlap between two keyword sets — enough to spot a project that
// duplicates work already approved elsewhere.
function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export async function buildApprovalAdvisory(target: {
  name: string;
  description: string;
  teamName: string;
  requestedLimitUsd: number | null;
}): Promise<string | null> {
  try {
    const supabase = supabaseAdmin();
    const { data: approved } = await supabase
      .from("projects")
      .select("name, description, requested_limit_usd, teams:team_id(name)")
      .eq("approval_status", "approved")
      .limit(100);

    const history = (approved ?? []).map((p) => ({
      name: p.name as string,
      description: (p.description as string) ?? "",
      team: (p.teams as unknown as { name: string } | null)?.name ?? "-",
      requestedLimitUsd: p.requested_limit_usd as number | null,
    }));
    if (history.length === 0) return null;

    const notes: string[] = [];

    const targetWords = keywords(`${target.name} ${target.description}`);
    const closest = history
      .map((p) => ({ project: p, score: similarity(targetWords, keywords(`${p.name} ${p.description}`)) }))
      .sort((a, b) => b.score - a.score)[0];

    if (closest && closest.score >= 0.22) {
      notes.push(
        `This looks close to "${closest.project.name}" (${closest.project.team}), which is already approved — worth checking whether the work overlaps.`
      );
    }

    if (target.requestedLimitUsd != null) {
      const limits = history.map((p) => p.requestedLimitUsd).filter((l): l is number => typeof l === "number" && l > 0);
      if (limits.length >= 3) {
        const mean = limits.reduce((sum, l) => sum + l, 0) / limits.length;
        if (target.requestedLimitUsd > mean * 1.8) {
          notes.push(
            `The requested limit of $${target.requestedLimitUsd} is well above the average approved limit of $${Math.round(mean)}.`
          );
        } else if (target.requestedLimitUsd < mean * 0.4) {
          notes.push(
            `The requested limit of $${target.requestedLimitUsd} is well below the average approved limit of $${Math.round(mean)} — it may need topping up soon.`
          );
        }
      }
    }

    return notes.length > 0 ? notes.join(" ") : null;
  } catch {
    return null;
  }
}
