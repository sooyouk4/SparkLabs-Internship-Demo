"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "../components/page-header";
import { Help, dday, fmtMoney, tenderName } from "../components/ui";
import { companyKey } from "@/lib/company-merge";

type Match = {
  id: string;
  name: string;
  fit: number;
  reasons: string[];
  /** When this was handed off, if it was. */
  sentAt: string | null;
  sector: string;
};

type Row = {
  id: string;
  title: string;
  institution: string | null;
  closesAt: string | null;
  budget: number | null;
  detailUrl: string | null;
  matches: Match[];
};

/**
 * Tenders with the companies they might suit attached.
 *
 * The purpose of the screen is **choosing what to pass on**, so each company
 * name carries the reason it surfaced. A bare name convinces nobody, and
 * without the reason people go back and read the tender themselves.
 */
export default function PortfolioView({
  rows,
  companyCount,
  operator,
}: {
  rows: Row[];
  companyCount: number;
  /** The operating workspace's name, for the view switch. */
  operator: string;
}) {
  const [q, setQ] = useState("");
  const [minFit, setMinFit] = useState(0);
  /**
   * By tender or by company.
   *
   * Scanning wants tenders; **sending wants companies** — you contact a company
   * once, not once per tender. Same data, turned over.
   */
  const [by, setBy] = useState<"notice" | "company">("notice");
  const [copied, setCopied] = useState<string | null>(null);

  const shown = useMemo(() => {
    const key = companyKey(q);
    return rows
      .map((r) => ({ ...r, matches: r.matches.filter((m) => m.fit >= minFit) }))
      .filter((r) => r.matches.length > 0)
      .filter((r) => {
        if (!key) return true;
        // Searching a company name leaves **only the tenders that matched it** —
        // "what should I send this company" is the question people actually ask.
        return (
          r.matches.some((m) => companyKey(m.name).includes(key)) ||
          companyKey(r.title).includes(key)
        );
      });
  }, [rows, q, minFit]);

  return (
    <div className="min-h-screen bg-ink-50">
      <PageHeader
        title="Portfolio matching"
        subtitle="Each tender with the companies it might suit"
        right={
          <>
            <span className="flex rounded-lg border border-ink-200 bg-ink-100 p-[3px]">
              <Link
                href="/"
                className="rounded-[4px] px-3 py-1 text-[12px] font-semibold text-ink-500 transition hover:text-ink-800"
              >
                {operator}
              </Link>
              <span className="rounded-[4px] bg-surface px-3 py-1 text-[12px] font-semibold text-ink-900 shadow-[var(--shadow-raise)]">
                Portfolio
              </span>
            </span>
            <Link
              href="/admin"
              className="whitespace-nowrap rounded-lg border border-ink-200 bg-surface px-3 py-2 text-xs font-semibold text-ink-700 transition hover:border-ink-300 hover:bg-ink-50"
            >
              Manage companies
            </Link>
          </>
        }
      />

      <main id="main" tabIndex={-1} className="space-y-4 px-6 pb-24 pt-5">
        <section className="flex flex-wrap items-center gap-3 rounded-[12px] border border-ink-200 bg-surface px-4 py-3">
          <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink-800">
            {shown.length} tenders · {companyCount} companies
            <Help
              wide
              text={
                "For every open tender, each company's intake keywords, business plan vocabulary, prior work with the buying authority, contract-size bands and deadline bands are combined into a fit number.\n\n" +
                "This is a shortlist, not a score. Pick what looks worth passing on, then open that company's list and run proper screening to see the reasoning."
              }
            />
          </span>

          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a company or a tender"
            aria-label="Search"
            className="w-64 rounded-lg border border-ink-200 px-3 py-2 text-xs transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
          />

          <span className="flex rounded-lg border border-ink-200 bg-ink-100 p-[3px]">
            {(
              [
                ["notice", "By tender"],
                ["company", "By company"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                onClick={() => setBy(v)}
                className={`rounded-[4px] px-2.5 py-1 text-[12px] font-semibold transition ${
                  by === v
                    ? "bg-surface text-ink-900 shadow-sm"
                    : "text-ink-500 hover:text-ink-700"
                }`}
              >
                {label}
              </button>
            ))}
          </span>

          <label className="flex items-center gap-2 text-xs text-ink-500">
            <span className="whitespace-nowrap">Minimum fit</span>
            <input
              type="range"
              min={0}
              max={90}
              step={10}
              value={minFit}
              onChange={(e) => setMinFit(Number(e.target.value))}
              className="w-24"
            />
            <span className="tnum w-6 text-right font-medium text-ink-800">
              {minFit}
            </span>
          </label>
        </section>

        {by === "company" ? (
          <CompanyGroups rows={shown} copied={copied} onCopied={setCopied} />
        ) : shown.length === 0 ? (
          <p className="rounded-[12px] border border-dashed border-ink-300 bg-surface px-6 py-16 text-center text-sm text-ink-500">
            Nothing matches. Try lowering the minimum fit.
          </p>
        ) : (
          /* One surface with hairlines, not a bordered box per tender — the
             same change the main list took. */
          <div className="divide-y divide-ink-200 overflow-hidden rounded-[12px] border border-ink-200 bg-surface">
            {shown.map((r) => (
              <NoticeRow key={r.id} row={r} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

/**
 * Turned over by company — **the unit you send in.**
 *
 * Three tenders for one company go in one message, not three. So this is where
 * the message is assembled.
 */
function CompanyGroups({
  rows,
  copied,
  onCopied,
}: {
  rows: Row[];
  copied: string | null;
  onCopied: (id: string | null) => void;
}) {
  const groups = new Map<
    string,
    {
      name: string;
      items: {
        row: Row;
        fit: number;
        reason: string;
        sentAt: string | null;
        sector: string;
      }[];
    }
  >();
  for (const r of rows) {
    for (const m of r.matches) {
      const g = groups.get(m.id) ?? { name: m.name, items: [] };
      g.items.push({
        row: r,
        fit: m.fit,
        reason: m.reasons[0] ?? "",
        sentAt: m.sentAt,
        sector: m.sector,
      });
      groups.set(m.id, g);
    }
  }
  const list = [...groups.entries()]
    .map(([id, g]) => ({
      id,
      ...g,
      items: g.items.sort((a, b) => b.fit - a.fit),
      sentCount: g.items.filter((it) => it.sentAt).length,
      sector: g.items[0]?.sector ?? "",
    }))
    .sort(
      (a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name),
    );

  if (list.length === 0) {
    return (
      <p className="rounded-[12px] border border-dashed border-ink-300 bg-surface px-6 py-16 text-center text-sm text-ink-500">
        No companies match. Try lowering the minimum fit.
      </p>
    );
  }

  async function copy(g: {
    id: string;
    name: string;
    items: { row: Row; fit: number }[];
  }) {
    const text =
      `${g.name} — ${g.items.length} tender${g.items.length === 1 ? "" : "s"} that may suit you.\n\n` +
      g.items
        .map((it) => {
          const d = dday(it.row.closesAt);
          return (
            `· ${it.row.title}\n` +
            `  ${it.row.institution ?? "Buying authority unknown"}` +
            `${it.row.budget ? ` · ${fmtMoney(it.row.budget)}` : ""}` +
            `${d !== null ? ` · closes in ${d} days` : ""}\n` +
            `  ${it.row.detailUrl ?? ""}`
          );
        })
        .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      onCopied(g.id);
      setTimeout(() => onCopied(null), 1500);
    } catch {
      onCopied(null);
    }
  }

  /**
   * Mark as handed off.
   *
   * Separate from copying, because copying without sending happens. Recording
   * it at the moment of copying would leave a record that says "sent" when
   * nothing was — worse than no record at all.
   *
   * In the demo nothing is transmitted: the message goes to the clipboard and
   * the hand-off is stored locally.
   */
  async function mark(g: { id: string; items: { row: Row }[] }, undo: boolean) {
    const res = await fetch("/api/recommendations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: g.id,
        noticeIds: g.items.map((it) => it.row.id),
        undo,
      }),
    });
    if (res.ok) window.location.reload();
  }

  return (
    <div className="space-y-2">
      {list.map((g) => (
        <article
          key={g.id}
          className="rounded-[12px] border border-ink-200 bg-surface p-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-[14px] font-medium text-ink-900">{g.name}</h2>
            <span className="tnum rounded-md bg-ink-100 px-1.5 py-0.5 text-[12px] font-medium text-ink-500">
              {g.items.length}
            </span>
            {g.sector && (
              <span className="text-[12px] text-ink-500">{g.sector}</span>
            )}
            {g.sentCount > 0 && (
              <span
                className="rounded-md px-1.5 py-0.5 text-[12px] font-semibold"
                style={{
                  background: "var(--color-s5-tint)",
                  color: "var(--color-s5-text)",
                }}
              >
                {g.sentCount} handed off
              </span>
            )}
            <button
              onClick={() => copy(g)}
              title="Copy a message you can send to this company"
              className="ml-auto rounded-lg border border-ink-200 px-3 py-1.5 text-[12px] font-semibold text-ink-700 transition hover:border-ink-300 hover:bg-ink-50"
            >
              {copied === g.id ? "Copied" : "Copy message"}
            </button>
            <button
              onClick={() => mark(g, g.sentCount === g.items.length)}
              title="Record that these were handed off. Kept separate from copying, because copying without sending happens"
              className="rounded-lg border border-ink-200 px-3 py-1.5 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50"
            >
              {g.sentCount === g.items.length
                ? "Clear hand-off record"
                : "Mark as handed off"}
            </button>
          </div>

          <ul className="mt-2.5 space-y-1.5">
            {g.items.slice(0, 6).map((it) => {
              const d = dday(it.row.closesAt);
              return (
                <li
                  key={it.row.id}
                  className="flex flex-wrap items-baseline gap-x-2.5 text-[13px]"
                >
                  <span className="tnum w-7 shrink-0 font-medium text-ink-500">
                    {it.fit}
                  </span>
                  {it.sentAt && (
                    <span
                      title={`Handed off on ${it.sentAt.slice(0, 10)}`}
                      className="shrink-0 text-[12px] font-semibold"
                      style={{ color: "var(--color-s5-text)" }}
                    >
                      sent
                    </span>
                  )}
                  <a
                    href={it.row.detailUrl ?? "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-ink-800 hover:underline"
                  >
                    {tenderName(it.row.title)}
                  </a>
                  <span className="text-[12px] text-ink-500">
                    {it.row.institution ?? "Buying authority unknown"}
                    {it.row.budget ? ` · ${fmtMoney(it.row.budget)}` : ""}
                    {d !== null ? ` · ${d}d` : ""}
                  </span>
                </li>
              );
            })}
            {g.items.length > 6 && (
              <li className="text-[12px] text-ink-500">
                … and {g.items.length - 6} more
              </li>
            )}
          </ul>
        </article>
      ))}
    </div>
  );
}

function NoticeRow({ row }: { row: Row }) {
  const d = dday(row.closesAt);
  return (
    <article data-row className="px-4 py-3.5 transition-colors duration-150 hover:bg-ink-50">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-[14px] font-medium text-ink-900">
          {row.detailUrl ? (
            <a
              href={row.detailUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
              title="Open on the source portal"
            >
              {tenderName(row.title)}
            </a>
          ) : (
            row.title
          )}
        </h2>
        <span className="text-[12px] text-ink-500">
          {row.institution ?? "Buying authority unknown"}
        </span>
        {row.budget ? (
          <span className="tnum text-[12px] text-ink-500">
            {fmtMoney(row.budget)}
          </span>
        ) : null}
        {d !== null && (
          <span
            className="tnum text-[12px] font-semibold"
            style={{
              color:
                d <= 3
                  ? "var(--color-s2-text)"
                  : d <= 7
                    ? "var(--color-s3-text)"
                    : "var(--color-ink-500)",
            }}
          >
            {d}d
          </span>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {row.matches.map((m) => (
          /*
            Clicking opens the dashboard through that company's rubric. The fit
            number here is a shortlisting calculation, so before passing anything
            on it is worth seeing the real score and its reasoning.
          */
          <button
            key={m.id}
            onClick={() => {
              document.cookie = `bidsight_view=${encodeURIComponent(m.id)}; path=/; max-age=${60 * 60 * 24 * 30}`;
              window.location.href = "/";
            }}
            title={`${m.reasons.join(" · ")}\n\nOpen the list through ${m.name}'s rubric`}
            className="flex items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 py-1 pl-2 pr-1.5 text-[12px] transition hover:border-brand-400 hover:bg-brand-50"
          >
            <span className="font-semibold text-ink-800">{m.name}</span>
            {m.sentAt && (
              <span
                className="text-[12px] font-semibold"
                style={{ color: "var(--color-s5-text)" }}
              >
                sent
              </span>
            )}
            <span className="text-[12px] text-ink-500">
              {m.sector || m.reasons[0]}
            </span>
            <span
              className="tnum rounded-md px-1.5 py-0.5 text-[12px] font-medium"
              // One accent, on the candidates actually worth passing on. Three
              // tinted bands put colour on every chip, and this screen is
              // nothing but chips, so nothing led.
              style={
                m.fit >= 70
                  ? {
                      background: "var(--color-brand-50)",
                      color: "var(--color-brand-700)",
                    }
                  : {
                      background: "var(--color-ink-100)",
                      color: "var(--color-ink-500)",
                    }
              }
            >
              {m.fit}
            </span>
          </button>
        ))}
      </div>
    </article>
  );
}
