
export type MemberUsageRow = {
  name: string;
  email: string;
  role: string;
  seatTier: string;
  lastActive: string | null;
  daysActive: number;
  chats: number;
  messages: number;
  projectsCreated: number;
  pullRequests: number;
  codeSessions: number;
  fileEdits: number;
  coworkSessions: number;
  artifactsCreated: number;
  estimatedSpendUsd: number;
};

export type MemberAnalyticsPreview = {
  month: string; // "2026-07"
  dateRange: { from: string; to: string } | null;
  members: MemberUsageRow[];
  seatCount: number;
  activeCount: number;
  idleCount: number;
  totalSpendUsd: number;
};

function toNumber(v: unknown): number {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function periodFromFilename(filename: string): { month: string; range: { from: string; to: string } | null } {
  const m = filename.match(/(\d{4}-\d{2}-\d{2})-to-(\d{4}-\d{2}-\d{2})/);
  if (m) return { month: m[2].slice(0, 7), range: { from: m[1], to: m[2] } };
  return { month: new Date().toISOString().slice(0, 7), range: null };
}

export function parseMembersCsv(text: string, filename: string): MemberAnalyticsPreview | null {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return null;

  const headers = parseCsvLine(lines[0]).map((h) => h.replace(/"/g, "").trim());
  const col = (name: string) => headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const iEmail = col("Email");
  const iName = col("Name");
  if (iEmail === -1 || iName === -1) return null;

  const get = (cells: string[], i: number) => (i === -1 ? "" : (cells[i] ?? "").replace(/"/g, "").trim());

  const idx = {
    role: col("Role"),
    seat: col("Seat Tier"),
    last: col("Last Active"),
    days: col("Days Active"),
    chats: col("Chats"),
    messages: col("Messages"),
    projCreated: col("Projects Created"),
    pullRequests: col("Pull Requests"),
    codeSessions: col("Code sessions"),
    fileEdits: col("File Edits"),
    cowork: col("Cowork Sessions"),
    artifacts: col("Artifacts Created"),
    spend: col("Estimated Spend (USD)"),
  };

  const members: MemberUsageRow[] = [];
  for (const line of lines.slice(1)) {
    const c = parseCsvLine(line);
    const email = get(c, iEmail);
    if (!email) continue;
    members.push({
      name: get(c, iName) || email,
      email,
      role: get(c, idx.role),
      seatTier: get(c, idx.seat),
      lastActive: get(c, idx.last) || null,
      daysActive: toNumber(get(c, idx.days)),
      chats: toNumber(get(c, idx.chats)),
      messages: toNumber(get(c, idx.messages)),
      projectsCreated: toNumber(get(c, idx.projCreated)),
      pullRequests: toNumber(get(c, idx.pullRequests)),
      codeSessions: toNumber(get(c, idx.codeSessions)),
      fileEdits: toNumber(get(c, idx.fileEdits)),
      coworkSessions: toNumber(get(c, idx.cowork)),
      artifactsCreated: toNumber(get(c, idx.artifacts)),
      estimatedSpendUsd: toNumber(get(c, idx.spend)),
    });
  }
  if (members.length === 0) return null;

  const { month, range } = periodFromFilename(filename);
  const activeCount = members.filter((m) => m.daysActive > 0).length;
  return {
    month,
    dateRange: range,
    members: members.sort((a, b) => b.estimatedSpendUsd - a.estimatedSpendUsd || b.daysActive - a.daysActive),
    seatCount: members.length,
    activeCount,
    idleCount: members.length - activeCount,
    totalSpendUsd: members.reduce((sum, m) => sum + m.estimatedSpendUsd, 0),
  };
}

