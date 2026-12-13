import { TONE_TEXT, type Band } from "@/lib/ats-score";

const R = 45;
const ROUND = 2 * Math.PI * R;

/** The score as a ring, the number inside it. */
export function ScoreRing({ score, tone, className = "" }: { score: number; tone: Band["tone"]; className?: string }) {
  return (
    <div role="img" aria-label={`ATS score ${score} out of 100`} className={`relative shrink-0 ${TONE_TEXT[tone]} ${className}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="8" className="stroke-surface-container-high" />
        <circle
          cx="50" cy="50" r={R} fill="none" strokeWidth="8" stroke="currentColor" strokeLinecap="round"
          strokeDasharray={`${(ROUND * score) / 100} ${ROUND}`}
          className={score === 0 ? "opacity-0" : "transition-[stroke-dasharray] duration-700 motion-reduce:transition-none"}
        />
      </svg>
      <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-headline-xl font-bold leading-none tabular-nums text-on-surface">{score}</span>
        <span className="mt-0.5 text-caption text-on-surface-variant">of 100</span>
      </span>
    </div>
  );
}
