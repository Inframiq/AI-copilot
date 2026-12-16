import type { JDStatus, JobDescription } from "@career-copilot/types";

/** An application's statuses, grouped the way the Dashboard reads them,
 *  furthest along first. */
const STAGES: { label: string; of: JDStatus[]; color: string }[] = [
  { label: "accepted", of: ["accepted"], color: "bg-on-primary-fixed" },
  { label: "offer", of: ["offer"], color: "bg-on-primary-fixed-variant" },
  { label: "interviewing", of: ["interview", "final_round"], color: "bg-primary" },
  { label: "applied", of: ["applied"], color: "bg-primary-fixed-dim" },
  { label: "to apply", of: ["not_applied"], color: "bg-outline-variant" },
  { label: "rejected", of: ["rejected"], color: "bg-outline" },
];

/** Where the applications stand: a bar split by stage, and its key. */
export function StageBar({ jds }: { jds: JobDescription[] }) {
  const stages = STAGES.map((s) => ({
    ...s,
    count: jds.filter((jd) => s.of.includes(jd.status)).length,
  })).filter((s) => s.count > 0);
  if (stages.length === 0) return null;
  return (
    <div className="flex flex-col gap-sm">
      <div aria-hidden className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
        {stages.map((s) => (
          <span key={s.label} className={s.color} style={{ flexGrow: s.count, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-md gap-y-0.5 lg:grid lg:grid-cols-2 text-caption font-normal text-on-surface-variant">
        {stages.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${s.color}`} />
            <span className="tabular font-medium text-on-surface">{s.count}</span> {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
