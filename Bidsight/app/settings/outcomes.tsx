import { calibrate, gradeName, outcomeOf, type Calibration, type OutcomeRow } from "@/lib/calibration";

/**
 * "Was our judgement right?"
 *
 * Placed at the top of settings on purpose. Whoever came to edit the rubric
 * should see the past results **before** they change anything — otherwise the
 * edit is made on instinct, and next time there is still no way to know.
 */
export default function Outcomes({
  rows,
  ourNames,
}: {
  rows: OutcomeRow[];
  /** Names that count as us — records spell companies inconsistently. */
  ourNames: string[];
}) {
  const cal = calibrate(rows, ourNames);

  return (
    <section className="border-y border-ink-200 bg-surface px-6 py-5">
      <h2 className="text-[13px] font-medium text-ink-900">
        What the past results say about the rubric
        <span className="ml-1.5 font-medium text-ink-500">
          <span className="tnum">{rows.length}</span> with an award attached ·{" "}
          <span className="tnum">{cal.decided}</span> settled
        </span>
      </h2>
      <p className="prose-body mt-1.5 text-[13px] text-ink-600">{cal.verdict}</p>

      {cal.decided > 0 && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {cal.buckets.filter((b) => b.decided > 0).map((b) => (
              <div
                key={b.grade}
                className="min-w-[150px] flex-1 rounded-lg border border-ink-200 px-3 py-2.5"
              >
                <div className="text-[12px] font-semibold text-ink-500">{b.grade}</div>
                <div className="tnum mt-0.5 text-[18px] font-semibold text-ink-900">
                  {b.winRate === null ? (
                    <span className="text-ink-500">—</span>
                  ) : (
                    `${Math.round(b.winRate * 100)}%`
                  )}
                </div>
                <div className="tnum text-[12px] text-ink-500">
                  {b.decided === 0 ? "no sample" : `${b.won} won of ${b.decided}`}
                </div>
              </div>
            ))}
          </div>

          {cal.priceRatio !== null && (
            <p className="prose-body mt-3 text-[13px] text-ink-600">
              Contracts were awarded at a median of{" "}
              <b>{Math.round(cal.priceRatio * 100)}%</b> of the published value. The contract-value
              criterion scores <b>the published figure</b>, so what actually arrives is that much
              less — worth remembering when setting the bands.
            </p>
          )}
        </>
      )}

      {rows.length > 0 && <OutcomeTable cal={cal} ourNames={ourNames} />}
    </section>
  );
}

function OutcomeTable({ cal, ourNames }: { cal: Calibration; ourNames: string[] }) {
  // Historical awards carry no score of ours, so on a table of only those the
  // column is an em-dash twelve times over. Render it when it has something.
  const anyScored = cal.rows.some((r) => r.total !== null);
  return (
    <div className="thin-scroll mt-4 overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-[13px]">
        <thead>
          <tr className="border-b border-ink-200 text-[12px] font-medium text-ink-500">
            <th className="py-2 pr-3 font-medium">Tender</th>
            {anyScored && <th className="w-[110px] py-2 pr-3 font-medium">Our score</th>}
            <th className="w-[96px] py-2 pr-3 font-medium">Result</th>
            <th className="py-2 pr-3 font-medium">Awarded to</th>
            <th className="w-[140px] py-2 text-right font-medium">Award / value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {cal.rows.map((r) => {
            const outcome = outcomeOf(r, ourNames);
            const grade = gradeName(r.total, r.maxPossible);
            const ratio = r.winnerAmount && r.budget && r.budget > 0 ? r.winnerAmount / r.budget : null;
            return (
              <tr key={r.noticeId} className="align-top">
                <td className="py-2.5 pr-3">
                  <div className="font-semibold text-ink-800">{r.title}</div>
                  <div className="text-[12px] text-ink-500">
                    {r.institution ? `${r.institution} · ` : ""}
                    {fmtDate(r.closesAt)}
                  </div>
                </td>
                {anyScored && (
                  <td className="tnum py-2.5 pr-3 text-ink-700">
                    {r.total === null ? (
                      <span className="text-ink-500">not screened</span>
                    ) : (
                      <>
                        <b className="font-medium">{r.total}</b>
                        <span className="text-ink-500">/{r.maxPossible}</span>
                        <div className="text-[12px] text-ink-500">{grade ?? "—"}</div>
                      </>
                    )}
                  </td>
                )}
                <td className="py-2.5 pr-3">
                  <OutcomeChip outcome={outcome} label={r.proposalResult} />
                </td>
                <td className="py-2.5 pr-3 text-ink-600">{r.winner ?? "—"}</td>
                <td className="tnum py-2.5 text-right text-ink-600">
                  {r.winnerAmount ? fmtMoney(r.winnerAmount) : "—"}
                  {ratio !== null && (
                    <div className="text-[12px] text-ink-500">
                      {Math.round(ratio * 100)}% of value
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Colour carries the result. **Unknown stays grey** — painting a tender we may
 * never have bid on as a loss would understate the win rate.
 */
function OutcomeChip({ outcome, label }: { outcome: string; label: string | null }) {
  const map: Record<string, { text: string; style: React.CSSProperties }> = {
    won: {
      text: "Won",
      style: {
        borderColor: "var(--color-s5)",
        background: "var(--color-s5-tint)",
        color: "var(--color-s5-text)",
      },
    },
    lost: {
      text: "Lost",
      style: {
        borderColor: "var(--color-s1)",
        background: "var(--color-s1-tint)",
        color: "var(--color-s1-text)",
      },
    },
    unknown: {
      text: label?.trim() || "Unknown",
      style: {
        borderColor: "var(--color-ink-200)",
        background: "var(--color-ink-50)",
        color: "var(--color-ink-500)",
      },
    },
  };
  const v = map[outcome] ?? map.unknown;
  return (
    <span
      className="inline-block rounded-md border px-1.5 py-0.5 text-[12px] font-semibold"
      style={v.style}
    >
      {v.text}
    </span>
  );
}

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtMoney(n: number) {
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `$${m >= 10 ? Math.round(m) : m.toFixed(1)}M`;
  }
  if (n >= 1_000) return `$${Math.round(n / 1_000).toLocaleString("en-US")}K`;
  return `$${n.toLocaleString("en-US")}`;
}
