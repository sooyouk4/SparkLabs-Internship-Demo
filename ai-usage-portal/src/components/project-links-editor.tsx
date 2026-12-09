"use client";

import { LINK_TYPE_LABEL, LINK_TYPE_ORDER, type LinkType, type ProjectLink } from "@/lib/project-links";

export { LINK_TYPE_LABEL };
export type { LinkType, ProjectLink };

const inputClass =
  "rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm";

export function emptyLink(): ProjectLink {
  return { type: "website", url: "" };
}

export default function ProjectLinksEditor({
  links,
  onChange,
}: {
  links: ProjectLink[];
  onChange: (links: ProjectLink[]) => void;
}) {
  function updateLink(i: number, patch: Partial<ProjectLink>) {
    onChange(links.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  function removeLink(i: number) {
    onChange(links.filter((_, idx) => idx !== i));
  }

  function addLink() {
    onChange([...links, emptyLink()]);
  }

  return (
    <div className="flex flex-col gap-2">
      {links.map((link, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <select
            value={link.type}
            onChange={(e) => updateLink(i, { type: e.target.value as LinkType })}
            className={`${inputClass} w-28 shrink-0`}
          >
            {LINK_TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {LINK_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
          {link.type === "custom" && (
            <input
              value={link.label ?? ""}
              onChange={(e) => updateLink(i, { label: e.target.value })}
              placeholder="Name (e.g. Figma)"
              className={`${inputClass} w-28 shrink-0`}
            />
          )}
          <input
            value={link.url}
            onChange={(e) => updateLink(i, { url: e.target.value })}
            type="url"
            placeholder="https://..."
            className={`${inputClass} flex-1 min-w-[10rem]`}
          />
          <button
            type="button"
            onClick={() => removeLink(i)}
            className="text-xs text-[var(--text-faint)] hover:text-[var(--alarm)] shrink-0"
          >
            Delete
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addLink}
        className="self-start text-xs text-[var(--accent)] hover:underline"
      >
        + Add a link
      </button>
    </div>
  );
}
