"use client";

import { Fragment, type ReactNode } from "react";

/**
 * A very small markdown renderer.
 *
 * The rubric and the company profile are markdown, and **the screening engine
 * reads them verbatim.** They used to be shown as raw text in a monospace
 * textarea, which had the merit that a person saw exactly what the engine saw —
 * but `**bold**` and `| tables |` appeared as punctuation, so it **could not be
 * read.** Least of all at six thousand characters.
 *
 * So reading gets a rendered view and editing opens the source.
 *
 * No library: this repository keeps its dependencies small, and the syntax in
 * use is narrow — headings, lists, tables, quotes, bold. That narrow range is
 * handled precisely. Anything unrecognised is **shown as text rather than
 * dropped** — losing document content silently is worse than showing a stray
 * symbol.
 */

/** Only `**bold**` and `` `code` `` are handled. */
function inline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(
        <b key={`${keyPrefix}-b${i}`} className="font-medium text-ink-900">
          {m[1]}
        </b>,
      );
    } else {
      out.push(
        <code
          key={`${keyPrefix}-c${i}`}
          className="rounded bg-ink-100 px-1 py-px font-mono text-[12px] text-ink-700"
        >
          {m[2]}
        </code>,
      );
    }
    last = m.index + m[0].length;
    i++;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Split one `| a | b |` line into cells. */
function cells(line: string): string[] {
  return line
    .replace(/^\s*\|/, "")
    .replace(/\|\s*$/, "")
    .split("|")
    .map((c) => c.trim());
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isDivider = (l: string) => /^\s*\|[\s:|-]+\|\s*$/.test(l);

export function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code
    if (line.trim().startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      i++;
      out.push(
        <pre
          key={key++}
          className="thin-scroll overflow-x-auto rounded-lg border border-ink-200 bg-ink-50 px-3.5 py-3 font-mono text-[12px] leading-relaxed text-ink-700"
        >
          {body.join("\n")}
        </pre>,
      );
      continue;
    }

    // Table — gather consecutive `|` lines
    if (isTableRow(line)) {
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        if (!isDivider(lines[i])) rows.push(cells(lines[i]));
        i++;
      }
      const [head, ...body] = rows;
      out.push(
        <div key={key++} className="thin-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                {head.map((c, n) => (
                  <th
                    key={n}
                    className="border-b border-ink-300 px-2.5 py-2 text-left font-medium text-ink-600"
                  >
                    {inline(c, `th${key}-${n}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, n) => (
                <tr key={n} className="align-top">
                  {r.map((c, m) => (
                    <td key={m} className="border-b border-ink-100 px-2.5 py-2 text-ink-700">
                      {inline(c, `td${key}-${n}-${m}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) {
      out.push(<hr key={key++} className="border-ink-200" />);
      i++;
      continue;
    }

    // Heading
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const size =
        level <= 2
          ? "text-[14px] font-semibold text-ink-900"
          : level === 3
            ? "text-[14px] font-medium text-ink-800"
            : "text-[13px] font-medium text-ink-600";
      out.push(
        <p key={key++} className={`${size} mt-1`}>
          {inline(h[2], `h${key}`)}
        </p>,
      );
      i++;
      continue;
    }

    // Block quote
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(
        <blockquote
          key={key++}
          className="border-l-[3px] border-ink-300 bg-ink-50 py-2 pl-3.5 pr-3 text-[13px] text-ink-600"
        >
          {body.map((b, n) => (
            <Fragment key={n}>
              {inline(b, `q${key}-${n}`)}
              {n < body.length - 1 && <br />}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    // List — one level of indent only; nothing here goes deeper
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const items: { depth: number; text: string }[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        const indent = /^\s*/.exec(lines[i])![0].length;
        items.push({
          depth: indent >= 2 ? 1 : 0,
          text: lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""),
        });
        i++;
      }
      out.push(
        <ul key={key++} className="space-y-1.5">
          {items.map((it, n) => (
            <li
              key={n}
              className={`flex gap-2 text-[13px] text-ink-700 ${it.depth ? "ml-5" : ""}`}
            >
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-400" />
              <span className="prose-body flex-1">{inline(it.text, `li${key}-${n}`)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Otherwise, a paragraph
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(#{1,6}\s|>|[-*+]\s|\d+\.\s|```|---)/.test(lines[i]) &&
      !isTableRow(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    out.push(
      <p key={key++} className="prose-body text-[13px] text-ink-700">
        {inline(para.join(" "), `p${key}`)}
      </p>,
    );
  }

  return <div className="space-y-3">{out}</div>;
}

/**
 * Split the document at each `##` heading.
 *
 * Six thousand characters in one column makes finding anything impossible.
 * Splitting by heading shows one section at a time.
 */
export function splitSections(md: string): { title: string; body: string }[] {
  const lines = md.split("\n");
  const out: { title: string; body: string[] }[] = [];
  for (const line of lines) {
    const h = /^##\s+(.*)$/.exec(line);
    if (h) out.push({ title: h[1].trim(), body: [] });
    else if (out.length) out[out.length - 1].body.push(line);
    else {
      // Content above the first heading is kept, not discarded.
      if (!out.length) out.push({ title: "Introduction", body: [] });
      out[0].body.push(line);
    }
  }
  return out
    .map((s) => ({ title: s.title, body: s.body.join("\n").trim() }))
    .filter((s) => s.body || s.title);
}
