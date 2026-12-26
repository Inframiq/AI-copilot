"use client";
import { useEffect, useState } from "react";
import { useReduced } from "@/components/marketing/useReduced";
import { SEGMENTS, segment } from "@/components/ui/controls";

/** Each line as written, its weak words apart, and reworded. The rewording
 * adds nothing the first line doesn't say: no figure, no bigger claim. */
const LINES = [
  { cut: "Was responsible for handling", rest: " customer complaints by email", verb: "Handled", now: " customer complaints by email" },
  { cut: "Helped with the making of", rest: " weekly sales reports for store managers", verb: "Helped prepare", now: " weekly sales reports for store managers" },
  { cut: "Did the training of", rest: " new team members on the billing system", verb: "Trained", now: " new team members on the billing system" },
] as const;

/** Two steps a line: its weak words struck, then the new wording in. */
const DONE = LINES.length * 2;
const STEP_MS = [1100, 750] as const;

/**
 * Improve Resume's picture: a page of a résumé whose lines are edited in
 * place, once, and then stay. The switch is the review's own (PointRow): the
 * person can turn the wording back and forth here before spending anything.
 */
export function LineEdits() {
  const reduce = useReduced();
  const [step, setStep] = useState(0);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const playing = chosen === null && !reduce;

  useEffect(() => {
    if (!playing || step >= DONE) return;
    const t = setTimeout(() => setStep(step + 1), STEP_MS[step % 2]);
    return () => clearTimeout(t);
  }, [playing, step]);

  const at = playing ? step : chosen === false ? 0 : DONE;
  const improved = chosen ?? at === DONE;

  return (
    <figure aria-label="An example resume, before and after" className="min-w-0 rounded-t-xl bg-white text-[#1b2440] shadow-2xl">
      <div className="flex items-start justify-between gap-md px-md pt-md max-2xs:flex-col max-2xs:gap-sm sm:px-lg sm:pt-lg">
        <div className="min-w-0">
          <p className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em] sm:text-[24px]">Ananya Rao</p>
          <p className="mt-0.5 text-body-sm text-[#5a6480]">Customer Support Executive</p>
        </div>
        <div role="group" aria-label="Example wording" className={`${SEGMENTS} shrink-0`}>
          <button type="button" aria-pressed={!improved} onClick={() => setChosen(false)} className={`tap ${segment(!improved)}`}>Original</button>
          <button type="button" aria-pressed={improved} onClick={() => setChosen(true)} className={`tap ${segment(improved)}`}>Improved</button>
        </div>
      </div>
      <div className="px-md pt-md sm:px-lg">
        <p className="border-b border-[#1b2440]/80 pb-1 text-label-md font-semibold">Experience</p>
        <p className="mt-sm flex flex-wrap justify-between gap-x-md text-label-md font-semibold">
          <span>Support Executive, Example Retail</span>
          <span className="font-normal text-[#5a6480]">2023 - 2026</span>
        </p>
        <ul className="mt-xs flex flex-col gap-0.5">
          {LINES.map((l, i) => {
            const struck = at > i * 2;
            const done = at > i * 2 + 1;
            const now = playing && struck && !done;
            return (
              <li
                key={l.verb}
                className={`-mx-2 grid grid-cols-[12px_minmax(0,1fr)] gap-x-1.5 rounded-lg px-2 py-1.5 text-body-md leading-snug transition-colors duration-300 xl:text-body-lg ${now ? "bg-[#fdeceb]" : ""}`}
              >
                <span aria-hidden className={`mt-[0.5em] h-1.5 w-1.5 rounded-full transition-colors duration-300 ${done ? "bg-[#0f968e]" : "bg-[#1b2440]/60"}`} />
                {/* Both wordings in one cell, so the page never changes height. */}
                <span className="grid">
                  <span aria-hidden={done} className={`im-was [grid-area:1/1] ${done ? "opacity-0" : ""}`}>
                    <span className="im-cut" data-struck={struck}>{l.cut}</span>{l.rest}
                  </span>
                  <span aria-hidden={!done} className="im-now [grid-area:1/1]" data-on={done}>
                    <mark className="rounded bg-[#c4ebe7] px-1 font-semibold text-[#07504b] [box-decoration-break:clone]">{l.verb}</mark>{l.now}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        {/* The next job, running off the bottom of the card. */}
        <p aria-hidden className="-mb-1.5 mt-md flex h-6 justify-between gap-x-md overflow-hidden whitespace-nowrap text-label-md font-semibold">
          <span>Support Associate, Example Couriers</span>
          <span className="font-normal text-[#5a6480] max-sm:hidden">2021 - 2023</span>
        </p>
      </div>
    </figure>
  );
}
