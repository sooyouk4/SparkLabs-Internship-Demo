"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function UsageSectionTabs({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <div className="flex items-center gap-4 border-b border-[var(--border)] overflow-x-auto">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`relative pb-2 whitespace-nowrap text-sm font-medium transition-colors ${
              active ? "text-[var(--text-strong)]" : "text-[var(--text-faint)] hover:text-[var(--text-strong)]"
            }`}
          >
            {item.label}
            {active && <span className="absolute left-0 right-0 -bottom-px h-0.5 rounded-full bg-[var(--accent)]" />}
          </Link>
        );
      })}
    </div>
  );
}
