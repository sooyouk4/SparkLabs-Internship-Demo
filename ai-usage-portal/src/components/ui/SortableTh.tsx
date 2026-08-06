"use client";

import { useMemo, useState, type ReactNode } from "react";

export type SortDir = "desc" | "asc";
export type SortState = { key: string; dir: SortDir } | null;

export type SortValue = number | string | null | undefined;

export function useTableSort<T>(
  rows: T[],
  valueOf: (row: T, key: string) => SortValue,
  initialKey?: string
) {
  const [sort, setSort] = useState<SortState>(initialKey ? { key: initialKey, dir: "desc" } : null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const dir = sort.dir === "desc" ? -1 : 1;
    return [...rows]
      .map((row, i) => ({ row, i }))
      .sort((a, b) => {
        const av = valueOf(a.row, sort.key);
        const bv = valueOf(b.row, sort.key);
        if (av === null || av === undefined) return bv === null || bv === undefined ? a.i - b.i : 1;
        if (bv === null || bv === undefined) return -1;
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir || a.i - b.i;
        return String(av).localeCompare(String(bv), "ko") * dir || a.i - b.i;
      })
      .map(({ row }) => row);
  }, [rows, sort, valueOf]);

  function toggle(key: string) {
    setSort((cur) => (cur?.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  }

  return { rows: sorted, sort, toggle };
}

function SortArrow({ dir }: { dir: SortDir | null }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      aria-hidden="true"
      className={`shrink-0 transition-[transform,opacity] ${dir ? "opacity-100" : "opacity-0 group-hover:opacity-40"} ${
        dir === "asc" ? "rotate-180" : ""
      }`}
    >
      <path d="M5 8L1.5 3h7L5 8Z" fill="currentColor" />
    </svg>
  );
}

export default function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
  className = "",
  children,
}: {
  label: ReactNode;
  sortKey: string;
  sort: SortState;
  onSort: (key: string) => void;
  align?: "left" | "right";
  className?: string;
  children?: ReactNode;
}) {
  const active = sort?.key === sortKey;
  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        aria-label={`Sort by ${typeof label === "string" ? label : sortKey}`}
        className={`group inline-flex items-center gap-1 w-full transition-colors hover:text-[var(--text-strong)] ${
          align === "right" ? "justify-end" : ""
        } ${active ? "text-[var(--text-strong)]" : ""}`}
      >
        {label}
        <SortArrow dir={active ? sort!.dir : null} />
      </button>
      {children}
    </th>
  );
}
