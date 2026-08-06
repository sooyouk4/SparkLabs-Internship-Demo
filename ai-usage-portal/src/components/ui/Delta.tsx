function Caret({ up }: { up: boolean }) {
  return (
    <svg
      width="8"
      height="8"
      viewBox="0 0 8 8"
      aria-hidden="true"
      className={`shrink-0 ${up ? "" : "rotate-180"}`}
    >
      <path d="M4 1L7.5 6.5H0.5L4 1Z" fill="currentColor" />
    </svg>
  );
}

export default function Delta({ pct, suffix = " on the previous period" }: { pct: number | null; suffix?: string }) {
  if (pct === null) {
    return <span className="text-sm font-medium text-[var(--text-faint)]">Not enough data to compare</span>;
  }
  const isUp = pct > 0;
  const isFlat = pct === 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-sm font-medium tabular-nums ${
        isFlat ? "text-[var(--text-faint)]" : isUp ? "text-[var(--up)]" : "text-[var(--down)]"
      }`}
    >
      {!isFlat && <Caret up={isUp} />}
      {isUp ? "+" : ""}
      {pct.toFixed(1)}%{suffix}
    </span>
  );
}
