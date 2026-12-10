import Badge, { BadgeTone } from "@/components/ui/Badge";
import RowLink from "@/components/ui/RowLink";

export type ProjectListRow = {
  id: string;
  teamName: string;
  name: string;
  ownerName: string | null;
  description: string | null;
  estimatedSavingsKrw: number | null;
  approvalStatus: "pending" | "approved" | "rejected";
};

function formatKrw(n: number) {
  return `₩${n.toLocaleString("en-US")}`;
}

const statusLabel: Record<ProjectListRow["approvalStatus"], string> = {
  pending: "Awaiting approval",
  approved: "Approved",
  rejected: "Rejected",
};
const statusTone: Record<ProjectListRow["approvalStatus"], BadgeTone> = {
  pending: "neutral",
  approved: "accent",
  rejected: "alarm",
};

export default function ProjectList({
  projects,
  showTeamColumn = true,
}: {
  projects: ProjectListRow[];
  showTeamColumn?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-muted)] text-left text-[var(--text-faint)]">
              {showTeamColumn && <th className="px-4 py-3.5 text-2xs font-medium ">Division</th>}
              <th className="px-4 py-3.5 text-2xs font-medium ">Project</th>
              <th className="px-4 py-3.5 text-2xs font-medium ">Owner</th>
              <th className="px-4 py-3.5 text-2xs font-medium ">Description</th>
              <th className="px-4 py-3.5 text-2xs font-medium ">Status</th>
              <th className="px-4 py-3.5 text-2xs font-medium text-right">Estimated savings</th>
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr
                key={p.id}
                className="group border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors transition-colors"
              >
                {showTeamColumn && (
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <Badge>{p.teamName}</Badge>
                  </td>
                )}
                <td className="px-4 py-3.5 whitespace-nowrap font-medium">{p.name}</td>
                <td className="px-4 py-3.5 whitespace-nowrap text-[var(--text-muted)]">
                  {p.ownerName ?? "-"}
                </td>
                <td
                  className="px-4 py-3.5 text-[var(--text-muted)] max-w-[280px] truncate"
                  title={p.description ?? undefined}
                >
                  {p.description ?? "-"}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <Badge tone={statusTone[p.approvalStatus]}>{statusLabel[p.approvalStatus]}</Badge>
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap text-[var(--accent)]">
                  {p.estimatedSavingsKrw ? formatKrw(p.estimatedSavingsKrw) : "-"}
                </td>
                <td className="px-2 py-3 text-right whitespace-nowrap">
                  <RowLink href={`/projects/${p.id}`} />
                </td>
              </tr>
            ))}
            {projects.length === 0 && (
              <tr>
                <td
                  colSpan={(showTeamColumn ? 7 : 6)}
                  className="px-4 py-6 text-center text-[var(--text-faint)]"
                >
                  No projects registered.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
