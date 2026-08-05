
export type LinkType = "website" | "vercel" | "github" | "supabase" | "custom";

export type ProjectLink = {
  type: LinkType;
  url: string;
  label?: string;
};

export const LINK_TYPE_ORDER: LinkType[] = ["website", "vercel", "github", "supabase", "custom"];

export const LINK_TYPE_LABEL: Record<LinkType, string> = {
  website: "Website",
  vercel: "Vercel",
  github: "GitHub",
  supabase: "Supabase",
  custom: "Other",
};

export function sortProjectLinks<T extends { type: LinkType }>(links: T[]): T[] {
  const rank = (t: LinkType) => {
    const i = LINK_TYPE_ORDER.indexOf(t);
    return i < 0 ? LINK_TYPE_ORDER.length : i;
  };
  return links
    .map((link, i) => ({ link, i }))
    .sort((a, b) => rank(a.link.type) - rank(b.link.type) || a.i - b.i)
    .map(({ link }) => link);
}
