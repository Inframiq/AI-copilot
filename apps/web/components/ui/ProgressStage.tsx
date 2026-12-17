"use client";
import { useEffect, useState } from "react";
import { Check, WarningCircle } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";

/** One thing the work goes through, and the second it starts at. */
export interface StageStep {
  label: string;
  at: number;
}

export interface StageFailure {
  title: string;
  message: string;
}

/** Past this, it says the work is slower than usual. */
const SLOW_AFTER = 60;

/** Buttons on a coloured stage: the main one, and the other. */
export const STAGE_WHITE = `inline-flex items-center justify-center gap-sm whitespace-nowrap rounded-lg bg-white font-semibold text-on-primary-fixed transition-colors hover:bg-primary-fixed disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const STAGE_OUTLINE = `inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-white/35 font-semibold text-white transition-colors hover:bg-white/15 ${FOCUS_RING}`;

/**
 * The whole page while KripaX is at work on one thing (reading an upload,
 * writing a letter), and when that fails: a picture of it, what is happening,
 * and the way on.
 */
export function ProgressStage({
  label,
  heading,
  picture,
  steps,
  opening = false,
  note,
  failure,
  className,
}: {
  /** What this is, to a screen reader. */
  label: string;
  heading: string;
  picture: React.ReactNode;
  steps: readonly StageStep[];
  /** It is done; the last step shows while the next page opens. */
  opening?: boolean;
  /** Under the steps: what the user can do meanwhile. */
  note?: string;
  failure: (StageFailure & { actions: React.ReactNode }) | null;
  className: string;
}) {
  return (
    <section
      aria-label={label}
      aria-busy={!failure}
      className={`flex min-h-[460px] flex-col overflow-hidden rounded-2xl p-md text-white sm:p-xl ${className}`}
    >
      <p title={heading} className="truncate text-label-md font-medium text-white/75">
        {heading}
      </p>
      <div className="my-auto flex flex-col items-center gap-lg py-lg sm:flex-row sm:gap-xl lg:gap-[72px] lg:px-xxl">
        {picture}
        {failure ? (
          <div role="alert" className="flex min-w-0 max-w-[26rem] flex-col gap-sm max-sm:items-center max-sm:text-center">
            <WarningCircle size={32} weight="fill" className="text-[#ffb4a8]" />
            <h2 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]">
              {failure.title}
            </h2>
            <p className="text-body-md text-white/85 [overflow-wrap:anywhere]">{failure.message}</p>
            <div className="mt-md flex flex-wrap gap-sm max-sm:justify-center">{failure.actions}</div>
          </div>
        ) : (
          <Steps steps={steps} opening={opening} note={note} />
        )}
      </div>
    </section>
  );
}

/** The seconds since it began, and the step they have reached. */
export function usePacedStep(steps: readonly StageStep[]): { seconds: number; current: number } {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  let current = 0;
  steps.forEach((s, i) => { if (seconds >= s.at) current = i; });
  return { seconds, current };
}

function Steps({ steps, opening, note }: { steps: readonly StageStep[]; opening: boolean; note?: string }) {
  const paced = usePacedStep(steps);
  const { seconds } = paced;
  let { current } = paced;
  if (opening) current = steps.length - 1;

  return (
    <div className="flex min-w-0 flex-col">
      <p className="sr-only" aria-live="polite">{steps[current].label}</p>
      <ol aria-hidden className="flex flex-col gap-md sm:gap-lg">
        {steps.map((step, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <li
              key={step.label}
              className={`flex items-center gap-3 transition-opacity duration-500 sm:gap-md ${done ? "opacity-75" : now ? "" : "opacity-40"}`}
            >
              <span className="relative flex h-7 w-7 shrink-0 items-center justify-center">
                {done ? (
                  <span className="tp-check flex h-7 w-7 items-center justify-center rounded-full bg-white text-on-primary-fixed">
                    <Check size={15} weight="bold" />
                  </span>
                ) : (
                  <>
                    <span
                      className={`absolute inset-0 rounded-full border-2 ${now ? "tp-ring border-white/25 border-t-white" : "border-white/50"}`}
                    />
                    {now && <span className="h-2 w-2 rounded-full bg-white" />}
                  </>
                )}
              </span>
              <span
                className={`font-display text-[17px] tracking-[-0.015em] sm:whitespace-nowrap sm:text-[19px] lg:text-[22px] ${now ? "font-semibold" : "font-medium"}`}
              >
                {step.label}
                {now ? "..." : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="tabular mt-lg pl-10 text-label-md font-normal text-white/75 sm:pl-11">
        {seconds >= SLOW_AFTER && !opening ? "Taking longer than usual. Still working." : `${seconds}s`}
      </p>
      {note && <p className="mt-xs pl-10 text-label-md font-normal text-white/75 sm:pl-11">{note}</p>}
    </div>
  );
}
