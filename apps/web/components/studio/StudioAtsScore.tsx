"use client";
import { Check, CircleNotch, LockSimple, WarningCircle } from "@phosphor-icons/react";
import type { AtsCheckOut, AtsReport, Subscription } from "@career-copilot/types";
import { AtsText, CARD, FixList, ScoreSummary } from "@/components/ats/AtsReportView";
import { PremiumOffer } from "@/components/plans/PremiumOffer";
import { SCORE_NOTE } from "@/lib/ats-score";
import { FOCUS_RING } from "@/lib/focus";
import { CanvasNotice } from "./CanvasNotice";

/**
 * The Studio's ATS score tab (the user, 2026-12-14, in place of the ATS
 * view): the ATS Checker's score for this résumé as it is on screen, made
 * and paid for only when asked. Beside it, free and without asking, what an
 * ATS would lose from the export; the other fixes and the text are Premium.
 */
export function StudioAtsScore({
  data,
  isPending,
  isError,
  onRetry,
  report,
  changed,
  cost,
  scoring,
  scoreError,
  onScore,
  subscription,
}: {
  /** The free check of the export. */
  data: AtsCheckOut | undefined;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  /** The score last paid for, or null. */
  report: AtsReport | null;
  /** The résumé or its look was edited since that score. */
  changed: boolean;
  cost: number;
  scoring: boolean;
  scoreError: string | null;
  onScore: () => void;
  subscription?: Subscription;
}) {
  if (isError) {
    return (
      <CanvasNotice
        tone="problem"
        icon={<WarningCircle size={28} />}
        title="The ATS check didn't run"
        detail="The résumé itself is unaffected. This is usually temporary."
        action={
          <button type="button" onClick={onRetry} className={`mt-xs rounded-xl bg-primary px-lg py-sm text-label-md text-on-primary transition-opacity hover:opacity-90 ${FOCUS_RING}`}>
            Try again
          </button>
        }
      />
    );
  }
  if (isPending || !data) {
    return (
      <CanvasNotice
        tone="working"
        icon={<CircleNotch size={28} className="animate-spin" />}
        title="Reading the export"
        detail="Rendering the PDF and pulling its text out the way a parser does."
      />
    );
  }

  const errors = data.findings.filter((f) => f.level === "error");
  const warnings = data.findings.filter((f) => f.level === "warning");

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-sm sm:gap-lg lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section aria-label="ATS score" className={`${CARD} flex flex-col gap-md`}>
        {report ? (
          <ScoreSummary report={report} />
        ) : (
          <div>
            <h2 className="text-label-lg font-semibold text-on-surface">ATS score</h2>
            <p className="mt-xs text-body-sm text-on-surface-variant">
              How well software reads this résumé, out of 100, on the exact PDF Export downloads.
            </p>
          </div>
        )}
        {report && changed && (
          <p role="status" className="text-body-sm text-on-surface">The résumé has changed since this score.</p>
        )}
        {(!report || changed) && (
          <button
            type="button"
            onClick={onScore}
            disabled={scoring}
            className={`flex items-center justify-center gap-sm rounded-xl bg-primary px-md py-sm text-label-md font-semibold text-on-primary shadow-md transition-all hover:shadow-lg active:scale-[0.98] disabled:opacity-60 ${FOCUS_RING}`}
          >
            {scoring && <CircleNotch size={16} className="animate-spin" aria-hidden />}
            {scoring ? "Scoring" : `${report ? "Score again" : "Get the ATS score"} · ${cost} credits`}
          </button>
        )}
        {scoreError && <p role="alert" className="text-body-sm text-error">{scoreError}</p>}
        <p className="text-caption text-on-surface-variant">{SCORE_NOTE}</p>
      </section>

      <div className="flex min-w-0 flex-col gap-sm sm:gap-lg">
        {errors.length > 0 ? (
          <FixList id="studio-fix-first" title="Fix first" lead="What an ATS would lose or misread." items={errors} />
        ) : (
          <section className={`${CARD} flex items-center gap-sm`}>
            <Check size={20} weight="bold" className="shrink-0 text-success" aria-hidden />
            <p className="text-body-md text-on-surface">Nothing an ATS would lose. Name, contact, headings and dates all come through.</p>
          </section>
        )}
        {warnings.length > 0 && (
          <FixList id="studio-improve" title="Improve" lead="Format and writing points worth fixing." items={warnings} />
        )}
        {data.locked && data.more > 0 && (
          <section aria-labelledby="studio-more" className={`${CARD} flex flex-col gap-md`}>
            <div className="flex items-start gap-sm">
              <LockSimple size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0">
                <h2 id="studio-more" className="text-label-lg font-semibold text-on-surface">{data.more} more to improve</h2>
                <p className="mt-xs text-body-sm text-on-surface-variant">
                  Format and writing points, and the text an ATS reads.
                </p>
              </div>
            </div>
            <PremiumOffer subscription={subscription} />
          </section>
        )}
        {data.text && <AtsText text={data.text.trim()} />}
      </div>
    </div>
  );
}
