"use client";
import { useEffect, useState } from "react";
import { TONE_TEXT, type Band } from "@/lib/ats-score";

const R = 45;
const ROUND = 2 * Math.PI * R;

const ARRIVE_MS = 900;

/** 0 up to *score* once, slowing as it gets there; *score* at once when not
 * asked for, or when the visitor prefers less motion. */
function useArriving(score: number, arrive: boolean): number {
  const [shown, setShown] = useState(() =>
    arrive && window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches ? 0 : score,
  );
  useEffect(() => {
    if (shown === score) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ARRIVE_MS);
      setShown(Math.round(score * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Only when the score itself changes: `shown` is this effect's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score]);
  return shown;
}

/** The score as a ring, the number inside it. `arrive` counts it up once. */
export function ScoreRing({ score, tone, arrive = false, className = "" }: {
  score: number;
  tone: Band["tone"];
  arrive?: boolean;
  className?: string;
}) {
  const shown = useArriving(score, arrive);
  return (
    <div role="img" aria-label={`ATS score ${score} out of 100`} className={`relative shrink-0 ${TONE_TEXT[tone]} ${className}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="8" className="stroke-surface-container-high" />
        <circle
          cx="50" cy="50" r={R} fill="none" strokeWidth="8" stroke="currentColor" strokeLinecap="round"
          strokeDasharray={`${(ROUND * shown) / 100} ${ROUND}`}
          className={shown === 0 ? "opacity-0" : undefined}
        />
      </svg>
      <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-headline-xl leading-none tabular-nums text-on-surface">{shown}</span>
        <span className="mt-0.5 text-caption text-on-surface-variant">of 100</span>
      </span>
    </div>
  );
}
