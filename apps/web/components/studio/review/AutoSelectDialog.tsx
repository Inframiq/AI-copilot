"use client";
import { useState } from "react";
import { Checks, WarningCircle } from "@phosphor-icons/react";
import type { AtsFix } from "@/lib/api-client";
import { FOCUS_RING } from "@/lib/focus";
import { SKIP_LABEL, type Impact, type SkipReason } from "@/lib/point-impact";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { ImpactDots } from "./PointsLedger";

/**
 * Auto-select, when AI-written points are still unconfirmed. It selects the
 * best, not everything: the candidate's own reworded points, and of the
 * AI-written ones only the strong ones a role has room for (bestAiPicks),
 * ticked here with the rest unticked and the reason given. None of them go
 * on until the one confirmation is ticked — they are not in the résumé the
 * candidate wrote. "Only my points" leaves every AI-written point off.
 */
export function AutoSelectDialog({
  fixes,
  picked: suggested,
  skipped,
  impact,
  onSelect,
  onCancel,
}: {
  /** The AI-written points still waiting for a yes, strongest first. */
  fixes: AtsFix[];
  /** The ones Auto-select suggests (bestAiPicks), by fix id. */
  picked: string[];
  /** Why each of the others was left unticked. */
  skipped: Record<string, SkipReason>;
  /** Each point's impact, by "fix:<id>", when the re-score has named it. */
  impact: Record<string, Impact>;
  /** The AI points to include, by fix id — empty for "Only my points". */
  onSelect: (aiIds: string[]) => void;
  onCancel: () => void;
}) {
  const [ticked, setTicked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(suggested.map((id) => [id, true])),
  );
  const [confirmed, setConfirmed] = useState(false);
  const chosen = fixes.filter((f) => ticked[f.id]).map((f) => f.id);
  const asSuggested = chosen.length === suggested.length && suggested.every((id) => ticked[id]);

  return (
    <Sheet labelledBy="auto-select-title" describedBy="auto-select-help" onClose={onCancel} wide>
      <SheetBody>
        <SheetHeader
          eyebrow="Auto-select"
          titleId="auto-select-title"
          title="Select the best points"
          descriptionId="auto-select-help"
        >
          Your reworded points go on, except any the fact check flagged. The points below were written by AI and are
          not in your résumé; the strongest are ticked. Add only work you have actually done - interviews ask about
          every line.
        </SheetHeader>

        <ul aria-label="Points written by AI" className="flex max-h-[40vh] flex-col gap-xs overflow-y-auto">
          {fixes.map((f) => {
            const tier = impact[`fix:${f.id}`];
            const why = skipped[f.id];
            return (
              <li key={f.id}>
                <label className="flex cursor-pointer items-start gap-sm rounded-xl border border-outline-variant/40 px-sm py-xs hover:bg-surface-container">
                  <input
                    type="checkbox"
                    checked={!!ticked[f.id]}
                    onChange={(e) => setTicked((t) => ({ ...t, [f.id]: e.target.checked }))}
                    className={`mt-1 h-4 w-4 shrink-0 accent-primary ${FOCUS_RING}`}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body-sm text-on-surface">{f.text}</span>
                    <span className="text-caption text-on-surface-variant">
                      {f.type === "headline" ? "New headline" : "New bullet"} for “{f.gap}”
                      {why && <span data-testid={`skip-${f.id}`}> · {SKIP_LABEL[why]}</span>}
                    </span>
                  </span>
                  {tier !== undefined && <ImpactDots impact={tier} />}
                </label>
              </li>
            );
          })}
        </ul>

        <label
          className={`flex cursor-pointer items-start gap-sm rounded-xl border px-sm py-sm text-body-sm ${
            confirmed
              ? "border-primary/30 bg-primary-fixed/40 text-on-surface"
              : "border-tertiary-fixed-dim bg-tertiary-fixed/50 text-on-tertiary-fixed-variant"
          }`}
        >
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className={`mt-0.5 h-4 w-4 shrink-0 accent-primary ${FOCUS_RING}`}
          />
          <span className="flex items-start gap-xs">
            {!confirmed && <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" />}
            I have checked the ticked points: I have done this work and can speak to it in an interview.
          </span>
        </label>

        <div className="flex flex-col-reverse gap-sm sm:flex-row">
          <button
            type="button"
            onClick={() => onSelect([])}
            className={`flex-1 rounded-lg border border-outline-variant/50 py-sm text-label-md text-on-surface hover:bg-surface-container ${FOCUS_RING}`}
          >
            Only my points
          </button>
          <button
            type="button"
            onClick={() => onSelect(chosen)}
            disabled={!confirmed || chosen.length === 0}
            className={`flex flex-[1.4] items-center justify-center gap-xs rounded-lg bg-primary py-sm text-label-md font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
          >
            <Checks size={16} weight="bold" />
            {asSuggested ? "Select best" : `Select mine + ${chosen.length} AI`}
          </button>
        </div>
      </SheetBody>
    </Sheet>
  );
}
