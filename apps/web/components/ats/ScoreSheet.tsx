"use client";
import { ArrowRight, ListChecks } from "@phosphor-icons/react";
import type { AtsReport } from "@career-copilot/types";
import { Sheet, SheetBody } from "@/components/ui/Sheet";
import { FOCUS_RING } from "@/lib/focus";
import { SCORE_NOTE, TONE_TEXT, band, fixes, isUnreadable } from "@/lib/ats-score";
import { ScoreRing } from "./ScoreRing";

/** The answer to a check: the score, how much there is to fix, and the two
 * ways on. Closing it leaves the full report. */
export function ScoreSheet({
  name,
  report,
  onFixes,
  onTailor,
}: {
  name: string;
  report: AtsReport;
  onFixes: () => void;
  onTailor: () => void;
}) {
  const b = band(report);
  const { first, next } = fixes(report);
  const unreadable = isUnreadable(report);
  const count = first.length + next.length;

  return (
    <Sheet labelledBy="ats-score-title" describedBy="ats-score-line" onClose={onFixes}>
      <SheetBody>
        <div className="pr-xl">
          <p className="font-label-caps text-label-caps uppercase text-primary">ATS score</p>
          <p className="mt-xs truncate text-body-sm text-on-surface-variant">{name}</p>
        </div>
        <div className="flex items-center gap-md sm:gap-lg">
          <ScoreRing score={report.score} tone={b.tone} className="h-28 w-28 sm:h-32 sm:w-32" />
          <div className="min-w-0">
            <h2 id="ats-score-title" className={`text-headline-lg font-bold ${TONE_TEXT[b.tone]}`}>{b.label}</h2>
            <p id="ats-score-line" className="mt-xs text-body-md text-on-surface">{b.line}</p>
            {!unreadable && (
              <p className="mt-xs text-body-sm text-on-surface-variant">
                {count === 0
                  ? "Nothing to fix."
                  : [first.length && `${first.length} to fix first`, next.length && `${next.length} to improve`].filter(Boolean).join(", ")}
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-sm">
          <button
            type="button"
            onClick={onFixes}
            {...(unreadable ? { "data-autofocus": true } : {})}
            className={`inline-flex flex-1 items-center justify-center gap-xs rounded-lg border border-outline-variant/50 py-sm text-label-md text-on-surface hover:bg-surface-container ${FOCUS_RING}`}
          >
            <ListChecks size={16} />
            {count === 0 ? "See the report" : "See what to fix"}
          </button>
          {!unreadable && (
            <button
              type="button"
              onClick={onTailor}
              data-autofocus
              className={`inline-flex flex-1 items-center justify-center gap-xs rounded-lg bg-primary py-sm text-label-md font-semibold text-on-primary transition-colors hover:bg-primary-container ${FOCUS_RING}`}
            >
              Tailor to a job
              <ArrowRight size={16} />
            </button>
          )}
        </div>
        <p className="text-caption text-on-surface-variant">{SCORE_NOTE}</p>
      </SheetBody>
    </Sheet>
  );
}
