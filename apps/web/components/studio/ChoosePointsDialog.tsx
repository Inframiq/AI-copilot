"use client";
import { useMemo, useState } from "react";
import { ArrowsLeftRight, Check, CircleNotch, Plus, Sparkle, X } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";
import type { PointPool } from "@/lib/point-pool";
import { Sheet } from "@/components/ui/Sheet";

/** Where a point came from, as its card says it. */
type Source = "resume" | "profile" | "original" | "ai";

interface Candidate {
  text: string;
  source: Source;
  /** The JD item an AI-written point was written for. */
  gap?: string;
}

/** A place in the section, as it will print: a point, or a gap left by one
 * taken off — the next point picked goes into it. */
type Slot = { kind: "point"; point: Candidate } | { kind: "gap"; was?: string };

const SOURCE_LABEL: Record<Exclude<Source, "ai">, string> = {
  resume: "Was on this résumé",
  profile: "From your profile",
  original: "Your wording before tailoring",
};

/**
 * The Studio's "Choose points" for one job or project, as two panes: the
 * section as it will print (left) and the points that could go in it
 * (right). Taking a point off leaves a gap where it stood, and the next one
 * picked fills it — so Replace is one click off, one click on, and the order
 * the résumé prints is the order shown. Opened from a point's Replace, that
 * point starts as the gap. The section's limit is shown as a meter and
 * enforced. An AI-written point goes on only with the confirmation ticked.
 * Only this résumé changes; the profile is left as it is.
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
  /** Opened from a point's Replace: that point, starting as the gap. */
  replacing?: string;
  /** The profile, source résumé or run still loading. */
  loadingMore: boolean;
  /** One of them could not be loaded. */
  moreFailed: boolean;
  /** The points the section is to hold, in the order it prints them. */
  onApply: (points: string[]) => void;
  onCancel: () => void;
}) {
  const { section } = pool;
  const noun = section.kind === "role" ? "job" : "project";
  const [slots, setSlots] = useState<Slot[]>(() =>
    pool.onResume.map((text) =>
      text === replacing ? { kind: "gap", was: text } : { kind: "point", point: { text, source: "resume" } },
    ),
  );
  const firstGap = slots.findIndex((s) => s.kind === "gap");
  const [target, setTarget] = useState<number | null>(firstGap >= 0 ? firstGap : null);
  const [confirmed, setConfirmed] = useState(false);

  const placed = slots.flatMap((s) => (s.kind === "point" ? [s.point] : []));
  const placedText = new Set(placed.map((p) => p.text));
  const full = placed.length >= section.max;
  const canAdd = !full || (target !== null && slots[target]?.kind === "gap");

  // Everything not in the section now: points taken off first (so a slip is
  // one click back), then the user's own, then the job's AI suggestions.
  const available = useMemo<Candidate[]>(
    () =>
      [
        ...pool.onResume.map((text): Candidate => ({ text, source: "resume" })),
        ...pool.yours.map((p): Candidate => ({ text: p.text, source: p.from })),
        ...pool.ai.map((f): Candidate => ({ text: f.text, source: "ai", gap: f.gap })),
      ].filter((c) => !placedText.has(c.text)),
    // placedText is derived from slots.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, slots],
  );
  const own = available.filter((c) => c.source !== "ai");
  const ai = available.filter((c) => c.source === "ai");
  const aiPlaced = placed.filter((p) => p.source === "ai");
  const result = placed.map((p) => p.text);
  const changed = result.length !== pool.onResume.length || result.some((t, i) => t !== pool.onResume[i]);
  const blocked = aiPlaced.length > 0 && !confirmed;

  const nextGap = (list: Slot[]) => {
    const gap = list.findIndex((s) => s.kind === "gap");
    return gap >= 0 ? gap : null;
  };

  function add(c: Candidate) {
    if (!canAdd) return;
    const next = [...slots];
    if (target !== null && next[target]?.kind === "gap") next[target] = { kind: "point", point: c };
    else next.push({ kind: "point", point: c });
    setSlots(next);
    setTarget(nextGap(next));
  }

  function takeOff(i: number) {
    const s = slots[i];
    if (s?.kind !== "point") return;
    const next = [...slots];
    next[i] = { kind: "gap", was: s.point.text };
    setSlots(next);
    setTarget(i);
  }

  function closeGap(i: number) {
    const next = slots.filter((_, j) => j !== i);
    setSlots(next);
    setTarget(target === null || target === i ? nextGap(next) : target > i ? target - 1 : target);
  }

  let number = 0;

  return (
    <Sheet labelledBy="choose-points-title" describedBy="choose-points-help" onClose={onCancel} workspace>
      {/* ── Head ─────────────────────────────────────────────── */}
      <header className="shrink-0 border-b border-outline-variant/30 px-md pb-md pt-md sm:px-lg sm:pt-lg">
        <div className="flex flex-wrap items-end justify-between gap-x-lg gap-y-sm pr-xl">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-label-caps uppercase text-primary">
              {replacing ? <ArrowsLeftRight size={13} weight="bold" /> : null}
              {replacing ? "Replace point" : "Choose points"}
            </p>
            <h2 id="choose-points-title" className="mt-1 line-clamp-2 text-headline-md text-on-surface">
              {section.label}
            </h2>
            <p id="choose-points-help" className="mt-0.5 text-body-sm text-on-surface-variant">
              Up to {section.max} points. Take one off and the next you pick takes its place.
            </p>
          </div>
          <CapacityMeter placed={placed} max={section.max} />
        </div>
      </header>

      {/* ── Two panes ────────────────────────────────────────── */}
      <div className="grid min-h-0 flex-1 grid-cols-1 content-start overflow-y-auto scrollbar-none md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:content-stretch md:overflow-hidden">
        {/* The section as it will print. */}
        <section
          aria-labelledby="choose-on"
          className="relative flex flex-col bg-surface-container-low md:min-h-0 md:border-r md:border-outline-variant/30"
        >
          <h3
            id="choose-on"
            className="shrink-0 px-md pb-xs pt-md text-label-caps uppercase text-on-surface-variant sm:px-lg"
          >
            On this résumé
          </h3>
          <ol className="flex flex-col gap-xs px-md pb-lg sm:px-lg md:min-h-0 md:flex-1 md:overflow-y-auto md:scrollbar-none">
            {slots.length === 0 && (
              <li className="rounded-xl border border-dashed border-outline-variant px-md py-lg text-center text-body-sm text-on-surface-variant">
                No points yet. Pick one to add it.
              </li>
            )}
            {slots.map((s, i) => {
              if (s.kind === "gap") {
                const on = target === i;
                return (
                  <li key={`gap-${i}`} className="group relative">
                    <button
                      type="button"
                      onClick={() => setTarget(i)}
                      aria-pressed={on}
                      aria-label={s.was ? `Empty place, was: ${s.was}` : "Empty place"}
                      className={`flex w-full flex-col gap-1 rounded-xl border-2 border-dashed px-md py-sm pr-10 text-left transition-colors ${FOCUS_RING} ${
                        on ? "border-primary/60 bg-primary-fixed/50" : "border-outline-variant bg-surface-container-lowest/60 hover:border-primary/40"
                      }`}
                    >
                      <span className={`text-label-sm font-semibold ${on ? "text-primary" : "text-on-surface-variant"}`}>
                        {on ? "Next point goes here" : "Empty place"}
                      </span>
                      {s.was && (
                        <span className="line-clamp-2 text-body-sm text-on-surface-variant/80 line-through decoration-outline/60">
                          {s.was}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => closeGap(i)}
                      aria-label="Close this gap"
                      title="Close this gap"
                      className={`absolute right-2 top-2 rounded-full p-1 text-on-surface-variant hover:bg-surface-container-high ${FOCUS_RING}`}
                    >
                      <X size={14} />
                    </button>
                  </li>
                );
              }
              number += 1;
              const isAi = s.point.source === "ai";
              return (
                <li
                  key={`pt-${s.point.text}`}
                  className="group flex items-start gap-sm rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-sm py-sm shadow-[0_1px_2px_rgba(23,24,29,0.04)]"
                >
                  <span
                    aria-hidden
                    className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                      isAi ? "bg-tertiary-fixed text-on-tertiary-fixed-variant" : "bg-primary-fixed text-on-primary-fixed-variant"
                    }`}
                  >
                    {number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-sm leading-relaxed text-on-surface">{s.point.text}</span>
                    {s.point.source !== "resume" && <SourceTag c={s.point} />}
                  </span>
                  <button
                    type="button"
                    onClick={() => takeOff(i)}
                    aria-label={`Take off: ${s.point.text}`}
                    title="Take off"
                    className={`shrink-0 rounded-full p-1.5 text-on-surface-variant transition-colors hover:bg-error-container hover:text-on-error-container ${FOCUS_RING}`}
                  >
                    <X size={14} weight="bold" />
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {/* What could go in it. */}
        <section aria-labelledby="choose-add" className="relative flex flex-col md:min-h-0">
          <div className="shrink-0 px-md pb-xs pt-md sm:px-lg">
            <h3 id="choose-add" className="text-label-caps uppercase text-on-surface-variant">
              Add a point
            </h3>
            {!canAdd && (
              <p role="status" className="mt-1 text-caption text-primary">
                This {noun} holds {section.max} points. Take one off to add another.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-md px-md pb-lg sm:px-lg md:min-h-0 md:flex-1 md:overflow-y-auto md:scrollbar-none">
            {own.length > 0 && (
              <PickList title="Your points" items={own} disabled={!canAdd} onPick={add} />
            )}
            {ai.length > 0 && (
              <PickList
                title="AI suggestions for this job"
                hint="Written from the job description, not your résumé."
                items={ai}
                disabled={!canAdd}
                onPick={add}
              />
            )}
            {loadingMore && (
              <div aria-live="polite" className="flex flex-col gap-xs">
                <span className="flex items-center gap-xs text-caption text-on-surface-variant">
                  <CircleNotch size={12} className="animate-spin" /> Loading your other points…
                </span>
                {[0, 1].map((k) => (
                  <span key={k} className="h-16 animate-pulse rounded-xl bg-surface-container" />
                ))}
              </div>
            )}
            {!loadingMore && own.length === 0 && ai.length === 0 && (
              <p className="rounded-xl bg-surface-container-low px-md py-lg text-center text-body-sm text-on-surface-variant">
                No other points for this {noun}. Points added to it on your Profile appear here.
              </p>
            )}
            {moreFailed && !loadingMore && (
              <p role="alert" className="text-body-sm text-error">
                Some of your points could not be loaded. Close and try again.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* ── Foot ─────────────────────────────────────────────── */}
      <footer className="shrink-0 border-t border-outline-variant/30 bg-surface-container-lowest px-md pb-md pt-sm sm:px-lg">
        {aiPlaced.length > 0 && (
          <label
            className={`mb-sm flex cursor-pointer items-start gap-sm rounded-xl border px-sm py-sm text-body-sm transition-colors ${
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
            <span>
              I have done the work in the {aiPlaced.length === 1 ? "AI-written point" : `${aiPlaced.length} AI-written points`}{" "}
              and can speak to it in an interview.
            </span>
          </label>
        )}
        <div className="flex items-center justify-end gap-sm">
          <button
            type="button"
            onClick={onCancel}
            className={`rounded-xl px-md py-sm text-label-md text-on-surface-variant hover:bg-surface-container ${FOCUS_RING}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onApply(result)}
            disabled={!changed || blocked}
            className={`flex items-center gap-xs rounded-xl bg-primary px-lg py-sm text-label-md font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
          >
            <Check size={16} weight="bold" />
            Apply changes
          </button>
        </div>
      </footer>
    </Sheet>
  );
}

/** The section's limit as segments: one per place, filled per point, the
 * AI-written ones in their own colour. */
function CapacityMeter({ placed, max }: { placed: Candidate[]; max: number }) {
  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <span role="status" className="text-label-sm tabular-nums text-on-surface-variant">
        <span className="font-semibold text-on-surface">{placed.length}</span> of {max} points
      </span>
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 w-5 rounded-full transition-colors ${
              i < placed.length ? (placed[i].source === "ai" ? "bg-tertiary" : "bg-primary") : "bg-outline-variant/50"
            }`}
          />
        ))}
      </span>
    </div>
  );
}

function SourceTag({ c }: { c: Candidate }) {
  if (c.source === "ai") {
    return (
      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-tertiary-fixed px-2 py-0.5 text-[11px] font-medium text-on-tertiary-fixed-variant">
        <Sparkle size={10} weight="fill" /> AI · {c.gap}
      </span>
    );
  }
  return <span className="mt-1 block text-caption text-on-surface-variant">{SOURCE_LABEL[c.source]}</span>;
}

function PickList({
  title,
  hint,
  items,
  disabled,
  onPick,
}: {
  title: string;
  hint?: string;
  items: Candidate[];
  disabled: boolean;
  onPick: (c: Candidate) => void;
}) {
  return (
    <div className="flex flex-col gap-xs">
      <p className="text-label-sm font-semibold text-on-surface">
        {title} <span className="font-normal text-on-surface-variant">· {items.length}</span>
      </p>
      {hint && <p className="-mt-1 text-caption text-on-surface-variant">{hint}</p>}
      <ul className="flex flex-col gap-xs">
        {items.map((c) => (
          <li key={c.text}>
            <button
              type="button"
              onClick={() => onPick(c)}
              disabled={disabled}
              aria-label={`Add: ${c.text}`}
              className={`group flex w-full items-start gap-sm rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-sm py-sm text-left transition-all enabled:hover:-translate-y-px enabled:hover:border-primary/40 enabled:hover:shadow-[0_4px_14px_rgba(27,58,143,0.10)] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm leading-relaxed text-on-surface">{c.text}</span>
                <SourceTag c={c} />
              </span>
              <span
                aria-hidden
                className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 text-primary transition-colors group-enabled:group-hover:bg-primary group-enabled:group-hover:text-on-primary"
              >
                <Plus size={13} weight="bold" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
