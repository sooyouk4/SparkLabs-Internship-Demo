import Link from "next/link";

export default function RowLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center justify-center w-7 h-7 rounded-full text-[var(--text-faint)] group-hover:text-[var(--accent)] group-hover:bg-[var(--accent-soft)] transition-colors"
      aria-label="View details"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </Link>
  );
}
