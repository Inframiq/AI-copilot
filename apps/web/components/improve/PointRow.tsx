"use client";
import { WarningCircle } from "@phosphor-icons/react";
import type { ImprovedPoint } from "@career-copilot/types";
import { BulletDiff } from "@/components/studio/review/BulletDiff";
import { NumberAsk } from "@/components/studio/review/NumberAsk";
import { SEGMENTS, segment } from "@/components/ui/controls";
import { offered, using, type Decisions } from "@/lib/improve-choices";

/** New wording or the person's own. */
export function WhichWording({ label, on, onChange, disabled, own = "Original" }: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled: boolean;
  own?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`${SEGMENTS} w-full shrink-0 sm:w-[190px]`}>
      <button type="button" aria-pressed={!on} disabled={disabled} onClick={() => onChange(false)} className={`tap ${segment(!on)}`}>
        {own}
      </button>
      <button type="button" aria-pressed={on} disabled={disabled} onClick={() => onChange(true)} className={`tap ${segment(on)}`}>
        Improved
      </button>
    </div>
  );
}

/** One point: the wording in use, what changed, what to check, and the
 * question for its real figure. */
export function PointRow({ point, decisions, disabled, adding, addError, onUse, onNumber }: {
  point: ImprovedPoint;
  decisions: Decisions;
  /** Saved already: shown, not changed. */
  disabled: boolean;
  adding: boolean;
  addError: string | null;
  onUse: (use: boolean) => void;
  onNumber: (figure: string) => void;
}) {
  const next = offered(point, decisions);
  const on = using(point, decisions);
  const added = decisions.points[point.id]?.text !== undefined;
  const reasons = added ? decisions.points[point.id].reasons ?? [] : point.reasons;

  return (
    <li className="flex min-w-0 flex-col gap-sm px-md py-md sm:px-lg">
      <div className="flex min-w-0 flex-col gap-sm sm:flex-row sm:items-start sm:justify-between sm:gap-lg">
        <div className="min-w-0 flex-1">
          <p className="text-body-md text-on-surface [overflow-wrap:anywhere]">
            {on && next !== null ? (
              <BulletDiff original={point.before} tailored={next} side="added" testId="improved-words" />
            ) : (
              point.before
            )}
          </p>
          {next !== null && (
            <p className="mt-xs text-body-sm text-on-surface-variant [overflow-wrap:anywhere]">
              <span className="font-medium">{on ? "Original: " : "Improved: "}</span>
              {on ? point.before : next}
            </p>
          )}
        </div>
        {next !== null && (
          <WhichWording label={`Wording for: ${point.before.slice(0, 60)}`} on={on} onChange={onUse} disabled={disabled} />
        )}
      </div>
      {reasons.length > 0 && (
        <p className="flex items-start gap-xs rounded-lg bg-tertiary-container/60 px-sm py-xs text-body-sm text-on-tertiary-container">
          <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" />
          <span>Check before using it. The new wording {reasons.join("; ")}.</span>
        </p>
      )}
      {point.question && !added && !disabled && (
        <NumberAsk id={`ask-${point.id}`} question={point.question} busy={adding} disabled={adding} onSubmit={onNumber} />
      )}
      {addError && <p role="alert" className="text-body-sm text-error">{addError}</p>}
    </li>
  );
}
