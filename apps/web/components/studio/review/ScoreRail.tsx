"use client";
import { BTN_MD, BTN_PRIMARY } from "@/components/ui/controls";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowsClockwise,
  CaretRight,
  Checks,
  CircleNotch,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { FOCUS_RING, PRESS } from "@/lib/focus";
import { isCertKey } from "@/lib/job-certifications";
import { useTailoringStore, type ScoreStepKey } from "@/stores/tailoring-store";
import { AUTO_SELECT_TITLE, confirmLine } from "./PointsLedger";

/** The JD match score as the review shows it: one decimal, so a point's
 * small step is seen (72.4), and 100 as plain 100. */
export function formatScore(n: number): string {
  const t = Math.round(n * 10) / 10;
  return t >= 100 ? "100" : t.toFixed(1);
}

/** A change in the score: "+0.4", "−1.2", "±0". */
export function signedScore(n: number): string {
  const t = Math.round(n * 10) / 10;
  return t > 0 ? `+${t.toFixed(1)}` : t < 0 ? `−${Math.abs(t).toFixed(1)}` : "±0";
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Counts from the last shown value to `value`, so a re-score reads as the
 * number moving rather than a swap. Instant under reduced motion. */
export function useAnimatedNumber(value: number, duration = 650): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      // To one decimal: the review's score moves in tenths.
      const next = Math.round((from + (value - from) * (1 - Math.pow(1 - p, 3))) * 10) / 10;
      shownRef.current = next;
      setShown(next);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return shown;
}

/** The most recent change to `value` — drives the "+4" pop and the glow.
 * Cleared after the animation so the same delta can pop again. */
function useDeltaPop(value: number | null): { delta: number; id: number } | null {
  const prev = useRef(value);
  const [pop, setPop] = useState<{ delta: number; id: number } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    if (before === null || value === null) return;
    const delta = Math.round((value - before) * 10) / 10;
    if (delta === 0) return;
    const id = Date.now();
    setPop({ delta, id });
    const t = setTimeout(() => setPop((p) => (p?.id === id ? null : p)), 1400);
    return () => clearTimeout(t);
  }, [value]);
  return pop;
}

function Arc({ from, to, r, c, className }: { from: number; to: number; r: number; c: number; className: string }) {
  const len = Math.max(0, ((to - from) / 100) * c);
  if (len <= 0) return null;
  return (
    <circle
      r={r}
      cx="50%"
      cy="50%"
      fill="none"
      strokeLinecap="butt"
      strokeDasharray={`${len} ${c}`}
      strokeDashoffset={-(from / 100) * c}
      className={`transition-[stroke-dasharray,stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none ${className}`}
    />
  );
}

/**
 * The live score. The base arc is the Before score in blue; the gain your
 * choices add over it lights up green (a loss shows in red). The number
 * counts to each new value and a "+N" rises off the dial.
 */
export function ScoreDial({ before, after, size = 176 }: { before: number; after: number; size?: number }) {
  const shown = useAnimatedNumber(after);
  const pop = useDeltaPop(after);
  const stroke = Math.round(size / 12);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const lo = Math.min(before, after);
  const hi = Math.max(before, after);
  const glow = pop ? (pop.delta > 0 ? "score-glow-up" : "score-glow-down") : "";

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className={`-rotate-90 ${glow}`}
        role="img"
        aria-label={`JD match ${formatScore(after)} with your choices, ${formatScore(before)} before tailoring`}
        strokeWidth={stroke}
      >
        <circle r={r} cx="50%" cy="50%" fill="none" className="stroke-surface-container-high" />
        <Arc from={0} to={lo} r={r} c={c} className="stroke-primary" />
        {after > before && <Arc from={before} to={after} r={r} c={c} className="stroke-success" />}
        {after < before && <Arc from={after} to={before} r={r} c={c} className="stroke-error/60" />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="tabular font-bold leading-none tracking-tight text-on-surface"
          style={{ fontSize: size * 0.26 }}
        >
          {formatScore(shown)}
        </span>
        <span className="mt-1 text-label-caps text-on-surface-variant">JD match</span>
      </div>
      {pop && (
        <span
          key={pop.id}
          aria-hidden
          className={`score-pop tabular absolute -right-2 top-1 rounded-full px-sm py-0.5 text-label-md font-bold shadow-md ${
            pop.delta > 0 ? "bg-success text-on-success" : "bg-error text-on-error"
          }`}
        >
          {signedScore(pop.delta)}
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {pop ? `Score ${pop.delta > 0 ? "up" : "down"} ${Math.abs(pop.delta).toFixed(1)} to ${formatScore(after)}` : ""}
      </span>
    </div>
  );
}

/** Spends a credit on click, so the first click arms it and the second
 * fires; it disarms itself after a few seconds. */
function TryAnotherButton({
  onTryAnother,
  again: { label, cost },
  className = "",
}: Pick<ScoreRailProps, "onTryAnother" | "again"> & { className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      onClick={() => {
        if (armed) {
          setArmed(false);
          onTryAnother();
        } else setArmed(true);
      }}
      className={`flex items-center justify-center gap-xs rounded-xl px-md py-sm text-label-sm ${PRESS} ${FOCUS_RING} ${
        armed
          ? "bg-tertiary-container text-on-tertiary-container"
          : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
      } ${className}`}
    >
      <ArrowsClockwise size={14} />
      {armed ? `Uses ${cost} - press again to confirm` : label}
    </button>
  );
}

function RunNote({ reusedRun }: { reusedRun: boolean }) {
  return (
    <p className="text-center text-caption text-on-surface-variant">
      {reusedRun
        ? "Same résumé, job and settings as last time - this is that result, no credit used."
        : "The same résumé and job always return this result."}
    </p>
  );
}

/** Phones and tablets: the dock only has room for the score and Apply, so
 * the rail's "Try another version" closes the list of points instead. */
export function RunAgain({
  onTryAnother,
  reusedRun,
  again,
  className = "",
}: Pick<ScoreRailProps, "onTryAnother" | "reusedRun" | "again"> & { className?: string }) {
  return (
    <div className={`flex flex-col items-center gap-xs ${className}`}>
      <TryAnotherButton onTryAnother={onTryAnother} again={again} />
      <RunNote reusedRun={reusedRun} />
    </div>
  );
}

/** What each kind of change added, in the order they're counted. */
export type ScoreBreakdownRow = { key: ScoreStepKey; delta: number };

const STEP_LABEL: Record<ScoreStepKey, string> = {
  start: "Your résumé, re-scored",
  headline: "Headline",
  summary: "Summary for this job",
  reworded: "Reworded points",
  ai_points: "Points written by AI",
  skills: "Skills",
  misc: "Miscellaneous points",
};

/**
 * Where "+N from tailoring" comes from, exactly: each row is what that kind
 * of change added on top of the rows above it, to one decimal, and together
 * they make the whole gain. Cards carry no per-point number (a point's own
 * number was what turning only it off changed, so overlapping points showed
 * ±0 and nothing added up); they show an impact level instead.
 */
export function ScoreBreakdown({ rows, className = "" }: { rows: ScoreBreakdownRow[]; className?: string }) {
  const shown = rows.filter((r) => Math.round(r.delta * 10) !== 0);
  // One added in the review counts in the skills step.
  const certificationAdded = useTailoringStore((s) =>
    Object.entries(s.bulletDecisions).some(([key, d]) => isCertKey(key) && d === "accept"));
  if (shown.length === 0) return null;
  return (
    <div className={`flex w-full flex-col gap-xs ${className}`}>
      <dl aria-label="Where the points come from" className="flex flex-col gap-0.5">
        {shown.map((r) => (
          <div key={r.key} className="flex items-baseline justify-between gap-sm text-body-sm">
            <dt className="text-on-surface-variant">{r.key === "skills" && certificationAdded ? "Skills and certifications" : STEP_LABEL[r.key]}</dt>
            <dd className={`tabular font-semibold ${r.delta < 0 ? "text-error" : "text-on-surface"}`}>{signedScore(r.delta)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-caption text-on-surface-variant">
        Counted in this order, each on top of the ones above. Every point you keep adds to the score; a
        higher-impact point adds more.
      </p>
    </div>
  );
}

export interface ScoreRailProps {
  /** What each kind of change added (ScoreBreakdown); null until scored. */
  breakdown?: ScoreBreakdownRow[] | null;
  before: number | null;
  after: number | null;
  updating: boolean;
  stale: boolean;
  onRetryScore: () => void;
  pointsOn: number;
  pointsTotal: number;
  skillsAdded: number;
  /** Left out for a job outside the field: there, nothing is picked for
   * the person, and the button with it. */
  onAutoSelect?: () => void;
  /** AI-written points still waiting for "I have actually done this". */
  unconfirmedAi?: number;
  /** Brings those points into view. */
  onShowUnconfirmed?: () => void;
  onClear: () => void;
  onApply: () => void;
  canApply: boolean;
  onTryAnother: () => void;
  /** What that button says, and what it costs in words ("10 credits"). */
  again: { label: string; cost: string };
  reusedRun: boolean;
}

function ScoreStatus({ updating, stale, onRetryScore }: Pick<ScoreRailProps, "updating" | "stale" | "onRetryScore">) {
  if (stale) {
    return (
      <button
        type="button"
        onClick={onRetryScore}
        className={`flex items-center gap-1 rounded-full bg-error-container px-sm py-0.5 text-caption text-on-error-container ${PRESS} ${FOCUS_RING}`}
      >
        <WarningCircle size={12} weight="fill" /> Score didn’t update - retry
      </button>
    );
  }
  return (
    <span
      className={`flex h-5 items-center gap-1 text-caption text-on-surface-variant transition-opacity ${
        updating ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden={!updating}
    >
      <CircleNotch size={12} className="animate-spin motion-reduce:animate-none" /> Updating…
    </span>
  );
}

/** What opens the breakdown, the same on every width. */
export function breakdownTitle(before: number, after: number): string {
  return formatScore(after) === formatScore(before)
    ? "Where the score comes from"
    : `Where the ${signedScore(after - before)} comes from`;
}

/** How long the popup takes to leave (globals.css, .rail-popup). */
const POPUP_OUT_MS = 140;

/** The breakdown, beside the panel and level with the line that opened it.
 * It folded open inside the panel before, where a laptop had no room for it
 * and the score had to scroll away. Closed by its own button, Escape, or a
 * press anywhere else. */
function BreakdownPopup({
  title,
  rows,
  top,
  closing,
  onClose,
  trigger,
}: {
  title: string;
  rows: ScoreBreakdownRow[];
  top: number;
  closing: boolean;
  onClose: () => void;
  trigger: React.RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    function onDown(e: Event) {
      const t = e.target as Node;
      // The line that opened it closes it on its own click.
      if (!ref.current?.contains(t) && !trigger.current?.contains(t)) close.current();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      close.current();
      trigger.current?.focus({ preventScroll: true });
    }
    // It stands where it was opened: a new window size would leave it there.
    const onResize = () => close.current();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [trigger]);

  return (
    <div className="absolute left-full z-20 ml-3 w-[300px] -translate-y-1/2" style={{ top }}>
      <div
        ref={ref}
        role="dialog"
        aria-label={title}
        tabIndex={-1}
        data-closing={closing || undefined}
        className="rail-popup relative rounded-2xl border border-outline-variant bg-surface-container-lowest p-md shadow-2xl outline-none"
      >
        <span
          aria-hidden
          className="absolute -left-[7px] top-1/2 h-3 w-3 -translate-y-1/2 rotate-45 border-b border-l border-outline-variant bg-surface-container-lowest"
        />
        <div className="mb-sm flex items-center justify-between gap-sm">
          <p className="text-label-md font-semibold text-on-surface">{title}</p>
          <button
            type="button"
            aria-label="Close"
            onClick={() => {
              onClose();
              trigger.current?.focus({ preventScroll: true });
            }}
            className={`-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface ${FOCUS_RING}`}
          >
            <X size={14} />
          </button>
        </div>
        {rows.some((r) => Math.round(r.delta * 10) !== 0) ? (
          <ScoreBreakdown rows={rows} />
        ) : (
          <p className="text-body-sm text-on-surface-variant">No changes to the score yet.</p>
        )}
      </div>
    </div>
  );
}

/** Desktop: the fixed left rail. Everything that answers "what will I get
 * if I apply now?" in one place that never scrolls away.
 *
 * Never taller than the window: it was, on every laptop, and Apply at its
 * foot came into view only at the very end of the points. So the actions
 * stay put and what is above them gives way, scrolling if it must. 7rem is
 * the page's header and the space around the rail. Windows under 640px tighten the
 * spacing, so it all still fits. */
export function ScoreRail(props: ScoreRailProps) {
  const { before, after, pointsOn, pointsTotal, skillsAdded } = props;
  const lift = before !== null && after !== null ? Math.round((after - before) * 10) / 10 : null;

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Where the breakdown popup stands; `closing` while it fades out.
  const [popup, setPopup] = useState<{ top: number; closing: boolean } | null>(null);
  const closePopup = () => setPopup((p) => (p && !p.closing ? { ...p, closing: true } : p));
  useEffect(() => {
    if (!popup?.closing) return;
    const t = setTimeout(() => setPopup(null), POPUP_OUT_MS);
    return () => clearTimeout(t);
  }, [popup]);
  function togglePopup() {
    if (popup && !popup.closing) return closePopup();
    const line = triggerRef.current!.getBoundingClientRect();
    setPopup({ top: line.top + line.height / 2 - rootRef.current!.getBoundingClientRect().top, closing: false });
  }

  return (
    <div ref={rootRef} className="relative">
      <div className="flex max-h-[calc(100dvh-7rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface-container-lowest">
        <div data-testid="rail-score" onScroll={closePopup} className="flex min-h-0 flex-col gap-[14px] overflow-y-auto overscroll-y-contain p-5 [@media(max-height:640px)]:gap-sm [@media(max-height:640px)]:py-md">
          {before !== null && after !== null && (
            <>
              <div className="relative flex flex-col items-center gap-sm">
                <ScoreDial before={before} after={after} size={120} />
                <div className="flex items-center justify-center gap-sm">
                  <span className="tabular whitespace-nowrap text-body-md text-on-surface-variant">Before {formatScore(before)}</span>
                  {lift !== null && lift !== 0 && (
                    <span
                      className={`tabular whitespace-nowrap rounded-full px-sm py-0.5 text-label-sm font-semibold ${
                        lift > 0 ? "bg-success-container text-on-success-container" : "bg-error-container text-on-error-container"
                      }`}
                    >
                      {signedScore(lift)} from tailoring
                    </span>
                  )}
                </div>
                {/* In the corner, so a re-score moves nothing. */}
                {!props.stale && <div className="absolute right-0 top-0"><ScoreStatus {...props} /></div>}
              </div>
              {props.stale && <div className="flex justify-center"><ScoreStatus {...props} /></div>}
            </>
          )}

          <dl className="grid grid-cols-2 gap-sm">
            <div className="rounded-2xl bg-surface-container-low px-sm py-2.5 text-center [@media(max-height:640px)]:py-xs">
              <dt className="text-caption text-on-surface-variant">Points on</dt>
              <dd className="tabular text-headline-md font-semibold text-on-surface">
                {pointsOn}<span className="text-body-sm font-normal text-on-surface-variant">/{pointsTotal}</span>
              </dd>
            </div>
            <div className="rounded-2xl bg-surface-container-low px-sm py-2.5 text-center [@media(max-height:640px)]:py-xs">
              <dt className="text-caption text-on-surface-variant">Skills added</dt>
              <dd className="tabular text-headline-md font-semibold text-on-surface">{skillsAdded}</dd>
            </div>
          </dl>
          {before !== null && after !== null && props.breakdown && (
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={popup !== null && !popup.closing}
              onClick={togglePopup}
              className={`flex items-center justify-center gap-1 self-center rounded-lg px-sm py-0.5 text-label-sm font-semibold text-primary hover:bg-primary/10 ${FOCUS_RING}`}
            >
              {breakdownTitle(before, after)}
              <CaretRight size={12} weight="bold" />
            </button>
          )}
        </div>

        <div data-testid="rail-actions" className="flex shrink-0 flex-col gap-2.5 border-t border-line px-5 pb-sm pt-md [@media(max-height:640px)]:gap-sm [@media(max-height:640px)]:pt-sm">
          <div className="flex gap-sm">
            {props.onAutoSelect && (
              <button
                type="button"
                onClick={props.onAutoSelect}
                title={AUTO_SELECT_TITLE}
                className={`flex h-11 flex-[1.3] items-center justify-center gap-xs whitespace-nowrap rounded-xl bg-primary/10 px-sm text-label-md font-semibold text-primary hover:bg-primary/15 active:bg-primary/25 ${PRESS} ${FOCUS_RING}`}
              >
                <Checks size={16} weight="bold" /> Auto-select
              </button>
            )}
            <button
              type="button"
              onClick={props.onClear}
              className={`flex h-11 flex-1 items-center justify-center gap-xs whitespace-nowrap rounded-xl border border-outline-variant px-sm text-label-md text-on-surface-variant hover:bg-surface-container hover:text-on-surface active:bg-surface-container-high ${PRESS} ${FOCUS_RING}`}
            >
              <X size={16} /> Clear all
            </button>
          </div>
          {(props.unconfirmedAi ?? 0) > 0 && (
            <button
              type="button"
              data-testid="rail-ai-confirm-needed"
              onClick={props.onShowUnconfirmed}
              className={`rounded-lg px-sm py-0.5 text-center text-caption text-on-surface-variant underline-offset-2 hover:text-on-surface hover:underline ${FOCUS_RING}`}
            >
              {confirmLine(props.unconfirmedAi!)}
            </button>
          )}
          <button
            type="button"
            onClick={props.onApply}
            disabled={!props.canApply}
            className={`group flex h-[54px] items-center justify-center gap-sm rounded-2xl bg-primary hover:bg-primary-container px-lg text-[17px] font-semibold text-on-primary active:brightness-90 disabled:cursor-not-allowed disabled:opacity-50 ${PRESS} ${FOCUS_RING}`}
          >
            Apply &amp; Preview
            <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" />
          </button>
          <TryAnotherButton onTryAnother={props.onTryAnother} again={props.again} />
          {props.reusedRun && <RunNote reusedRun />}
        </div>
      </div>
      {popup && props.breakdown && before !== null && after !== null && (
        <BreakdownPopup
          title={breakdownTitle(before, after)}
          rows={props.breakdown}
          top={popup.top}
          closing={popup.closing}
          onClose={closePopup}
          trigger={triggerRef}
        />
      )}
    </div>
  );
}

/** Phones and tablets: the same answer, pinned to the bottom edge. */
export function ScoreDock(props: ScoreRailProps) {
  const { before, after } = props;
  const shown = useAnimatedNumber(after ?? 0);
  const pop = useDeltaPop(after);
  return (
    <div className="flex items-center gap-sm">
      {before !== null && after !== null && (
        <div
          className="flex min-w-0 items-baseline gap-xs whitespace-nowrap"
          aria-label={`JD match ${formatScore(after)} with your choices, ${formatScore(before)} before tailoring`}
        >
          <span className="tabular text-headline-md font-bold text-on-surface">{formatScore(shown)}</span>
          <span className="tabular text-caption text-on-surface-variant">before {formatScore(before)}</span>
          {pop && (
            <span
              key={pop.id}
              aria-hidden
              className={`score-pop tabular rounded-full px-xs text-caption font-bold ${
                pop.delta > 0 ? "bg-success text-on-success" : "bg-error text-on-error"
              }`}
            >
              {signedScore(pop.delta)}
            </span>
          )}
        </div>
      )}
      {/* Only when there is something to say — a reserved-but-empty slot
          squeezed the score off a phone-width bar. */}
      {(props.stale || props.updating) && <ScoreStatus {...props} />}
      <button
        type="button"
        onClick={props.onApply}
        disabled={!props.canApply}
        className={`${BTN_PRIMARY} ${BTN_MD} ml-auto`}
      >
        Apply &amp; Preview <ArrowRight size={16} />
      </button>
    </div>
  );
}
