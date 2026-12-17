"use client";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { FOCUS_RING } from "@/lib/focus";
import { useJobCosts } from "@/lib/use-costs";

// Two lines on a phone, where the pair stays side by side.
const CHOICE = `${BTN_MD} h-auto! min-h-11 min-w-0 whitespace-normal! px-sm py-sm leading-tight`;

/** A job outside the person's field, before anything is made or charged:
 * leave it, take the skills and headline, or have new points written. */
export function LowMatchSheet({
  score,
  onChoose,
  onClose,
}: {
  score: number;
  onChoose: (mode: "basics" | "new_points") => void;
  /** Another job instead: also what closing it means. */
  onClose: () => void;
}) {
  const costs = useJobCosts();
  return (
    <Sheet labelledBy="low-match-title" describedBy="low-match-help" onClose={onClose}>
      <SheetBody>
        <SheetHeader
          eyebrow="Low match"
          tone="text-error"
          titleId="low-match-title"
          title="This job is outside your area of work"
          descriptionId="low-match-help"
        >
          Your résumé matches only {score}% of this job description. Rewording your existing points won&apos;t close that
          gap, but your skills and headline can be updated for the job.
        </SheetHeader>
        <div className="grid grid-cols-2 gap-x-sm gap-y-xs">
          <button type="button" onClick={onClose} data-autofocus className={`${BTN_SECONDARY} ${CHOICE}`}>
            Choose another job
          </button>
          <button type="button" onClick={() => onChoose("basics")} className={`${BTN_PRIMARY} ${CHOICE}`}>
            Update skills and headline
          </button>
          <p className="col-start-2 text-center text-caption text-on-surface-variant">{costs.basics}</p>
        </div>
        <div className="flex flex-col items-start gap-xs border-t border-line pt-md text-body-sm text-on-surface-variant">
          <p>New points can also be written for this job. You choose where each one goes and confirm that it is true.</p>
          <p>
            <button
              type="button"
              onClick={() => onChoose("new_points")}
              className={`rounded-sm font-semibold text-primary hover:underline ${FOCUS_RING}`}
            >
              Write new points
            </button>{" "}
            · {costs.newPoints}
          </p>
        </div>
      </SheetBody>
    </Sheet>
  );
}
