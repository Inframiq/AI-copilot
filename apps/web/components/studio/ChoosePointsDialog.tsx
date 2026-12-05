"use client";
import { useState } from "react";
import { CircleNotch, ListChecks, WarningCircle } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";
import type { PointPool } from "@/lib/point-pool";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";

const FROM_LABEL = { profile: "From your profile", original: "Your wording before tailoring" } as const;

/**
 * The Studio's "Choose points" for one job or project: what it shows now
 * (ticked), the candidate's other points for it and the AI-written points
 * its job's run suggested (unticked). Ticking stops at the section's limit,
 * so swapping is untick one, tick another. An AI-written point goes on only
 * with the confirmation ticked, as on the review. Only this résumé changes;
 * the profile is left as it is.
 */
export function ChoosePointsDialog({
  pool,
  replacing,
  loadingMore,
  moreFailed,
  onApply,
  onCancel,
}: {
  pool: PointPool;
  /** Opened from a point's Replace: that point, starting unticked. */
  replacing?: string;
  /** The profile, source résumé or run still loading. */
  loadingMore: boolean;
  /** One of them could not be loaded. */
  moreFailed: boolean;
  /** The points the section is to hold. */
  onApply: (chosen: string[]) => void;
  onCancel: () => void;
}) {
  const [ticked, setTicked] = useState<Set<string>>(
    () => new Set(pool.onResume.filter((b) => b !== replacing)),
  );
  const [confirmed, setConfirmed] = useState(false);
  const { section } = pool;
  const full = ticked.size >= section.max;
  const aiTicked = pool.ai.filter((f) => ticked.has(f.text));
  const changed =
    ticked.size !== pool.onResume.length || pool.onResume.some((b) => !ticked.has(b));
  const blocked = aiTicked.length > 0 && !confirmed;
  // In the order the résumé will print them: kept first, then the rest.
  const all = [...pool.onResume, ...pool.yours.map((p) => p.text), ...pool.ai.map((f) => f.text)];

  const toggle = (text: string, on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(text);
      else next.delete(text);
      return next;
    });

  const row = (text: string, caption: string | null, key: string) => {
    const on = ticked.has(text);
    const stopped = !on && full;
    return (
      <li key={key}>
        <label
          title={stopped ? `This ${section.kind === "role" ? "job" : "project"} holds up to ${section.max} points: untick one first` : undefined}
          className={`flex items-start gap-sm rounded-xl border px-sm py-xs ${
            on ? "border-primary/40 bg-primary/5" : "border-outline-variant/40"
          } ${stopped ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-surface-container"}`}
        >
          <input
            type="checkbox"
            checked={on}
            disabled={stopped}
            onChange={(e) => toggle(text, e.target.checked)}
            className={`mt-1 h-4 w-4 shrink-0 accent-primary ${FOCUS_RING}`}
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-sm text-on-surface">{text}</span>
            {caption && <span className="text-caption text-on-surface-variant">{caption}</span>}
          </span>
        </label>
      </li>
    );
  };

  return (
    <Sheet labelledBy="choose-points-title" describedBy="choose-points-help" onClose={onCancel} wide>
      <SheetBody>
        <SheetHeader eyebrow="Choose points" titleId="choose-points-title" title={section.label} descriptionId="choose-points-help">
          Tick the points this {section.kind === "role" ? "job" : "project"} shows, up to {section.max}. To replace one,
          untick it and tick another: the new point takes its place. Only this résumé changes; your profile stays as it
          is.
        </SheetHeader>

        {replacing && (
          <p data-testid="replacing" className="rounded-xl bg-surface-container px-sm py-xs text-body-sm text-on-surface-variant">
            Replacing “{replacing}”. Tick the point to put in its place.
          </p>
        )}

        <p role="status" className={`text-label-md ${full ? "text-primary" : "text-on-surface-variant"}`}>
          {ticked.size} of {section.max} points
        </p>

        <div className="flex max-h-[50vh] flex-col gap-md overflow-y-auto pr-xs">
          <section aria-labelledby="choose-on" className="flex flex-col gap-xs">
            <h3 id="choose-on" className="text-label-caps text-on-surface-variant">On your résumé</h3>
            {pool.onResume.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">No points yet.</p>
            ) : (
              <ul className="flex flex-col gap-xs">{pool.onResume.map((t, i) => row(t, null, `on-${i}`))}</ul>
            )}
          </section>

          <section aria-labelledby="choose-yours" className="flex flex-col gap-xs">
            <h3 id="choose-yours" className="text-label-caps text-on-surface-variant">Your other points</h3>
            {pool.yours.length > 0 ? (
              <ul className="flex flex-col gap-xs">{pool.yours.map((p, i) => row(p.text, FROM_LABEL[p.from], `own-${i}`))}</ul>
            ) : (
              !loadingMore && (
                <p className="text-body-sm text-on-surface-variant">
                  None for this {section.kind === "role" ? "job" : "project"} beyond what the résumé shows.
                </p>
              )
            )}
          </section>

          {pool.ai.length > 0 && (
            <section aria-labelledby="choose-ai" className="flex flex-col gap-xs">
              <h3 id="choose-ai" className="text-label-caps text-on-surface-variant">Suggested by AI for this job</h3>
              <ul className="flex flex-col gap-xs">
                {pool.ai.map((f) => row(f.text, `Written for “${f.gap}” — not from your résumé`, `ai-${f.id}`))}
              </ul>
            </section>
          )}

          {loadingMore && (
            <p className="flex items-center gap-xs text-body-sm text-on-surface-variant">
              <CircleNotch size={14} className="animate-spin" /> Loading your other points…
            </p>
          )}
          {moreFailed && !loadingMore && (
            <p role="alert" className="text-body-sm text-error">
              Some of your other points could not be loaded. Close and try again.
            </p>
          )}
        </div>

        {aiTicked.length > 0 && (
          <label
            className={`flex cursor-pointer items-start gap-sm rounded-xl px-sm py-sm text-body-sm ${
              confirmed ? "bg-primary/10 text-on-surface" : "bg-tertiary-container/60 text-on-tertiary-container"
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
              I have checked the ticked AI-written {aiTicked.length === 1 ? "point" : "points"}: I have done this work and
              can speak to it in an interview.
            </span>
          </label>
        )}

        <div className="flex flex-col-reverse gap-sm sm:flex-row">
          <button
            type="button"
            onClick={onCancel}
            className={`flex-1 rounded-lg border border-outline-variant/50 py-sm text-label-md text-on-surface hover:bg-surface-container ${FOCUS_RING}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onApply(all.filter((t) => ticked.has(t)))}
            disabled={!changed || blocked}
            className={`flex flex-[1.4] items-center justify-center gap-xs rounded-lg bg-primary py-sm text-label-md font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
          >
            <ListChecks size={16} weight="bold" />
            Use these points
          </button>
        </div>
      </SheetBody>
    </Sheet>
  );
}
