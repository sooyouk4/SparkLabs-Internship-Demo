import type { ReportContent } from "@/lib/reports";

function parse(content: string): ReportContent | null {
  try {
    const parsed = JSON.parse(content);
    if (typeof parsed === "object" && parsed !== null && "summary" in parsed) {
      return parsed as ReportContent;
    }
    return null;
  } catch {
    return null;
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-faint)] mb-1.5">
        {title}
      </h3>
      {children}
    </div>
  );
}

function BulletList({ items, accent }: { items: string[]; accent: string }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-sm text-[var(--text-strong)] leading-relaxed">
          <span className="mt-0.5 shrink-0" style={{ color: accent }}>
            →
          </span>
          {item}
        </li>
      ))}
    </ul>
  );
}

export default function ReportContentView({ content, compact = false }: { content: string; compact?: boolean }) {
  const parsed = parse(content);

  if (!parsed) {
    return (
      <div className={`whitespace-pre-wrap leading-relaxed ${compact ? "text-xs" : "text-sm"}`}>{content}</div>
    );
  }

  return (
    <div className={`flex flex-col ${compact ? "gap-4" : "gap-5"}`}>
      <p className={`leading-relaxed font-medium ${compact ? "text-xs" : "text-[15px]"}`}>{parsed.summary}</p>

      <div className={`grid grid-cols-1 ${compact ? "" : "sm:grid-cols-2"} gap-4`}>
        <Section title="Division spend highlights">
          <p className={`text-[var(--text-strong)] leading-relaxed ${compact ? "text-xs" : "text-sm"}`}>
            {parsed.teamHighlights}
          </p>
        </Section>
        <Section title="Usage by model and provider">
          <p className={`text-[var(--text-strong)] leading-relaxed ${compact ? "text-xs" : "text-sm"}`}>
            {parsed.modelUsage}
          </p>
        </Section>
      </div>

      {parsed.suggestions?.length > 0 && (
        <Section title="Suggestions">
          <BulletList items={parsed.suggestions} accent="var(--down)" />
        </Section>
      )}

      {parsed.nextChecks?.length > 0 && (
        <Section title="To check next time">
          <BulletList items={parsed.nextChecks} accent="var(--accent)" />
        </Section>
      )}
    </div>
  );
}
