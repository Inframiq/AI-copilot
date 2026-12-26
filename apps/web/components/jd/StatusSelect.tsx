import type { JDStatus, JobDescription } from "@career-copilot/types";
import { FIELD } from "@/components/ui/controls";
import { STATUS_DOT, STATUS_LABEL, STATUS_ORDER } from "@/lib/jd-status";

/** Where one job stands. */
export function StatusSelect({ jd, onChange, className = "" }: {
  jd: JobDescription;
  onChange: (status: JDStatus) => void;
  className?: string;
}) {
  return (
    <span className={`relative flex items-center ${className}`}>
      <span aria-hidden className={`pointer-events-none absolute left-3 h-1.5 w-1.5 rounded-full ${STATUS_DOT[jd.status]}`} />
      <select
        aria-label={`Status of ${jd.title}`}
        value={jd.status}
        onChange={(e) => onChange(e.target.value as JDStatus)}
        className={`${FIELD} select-field h-8 w-full cursor-pointer pl-6 text-label-sm font-medium`}
      >
        {STATUS_ORDER.map((s) => (
          <option key={s} value={s}>{STATUS_LABEL[s]}</option>
        ))}
      </select>
    </span>
  );
}
