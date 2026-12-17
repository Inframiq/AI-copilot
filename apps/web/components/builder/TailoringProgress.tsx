"use client";
import type { TailorMode } from "@career-copilot/types";
import { ProgressStage, usePacedStep, type StageStep } from "@/components/ui/ProgressStage";
import { TailoringScene, type TailoringMoment, type TailoringTarget } from "./TailoringScene";

/**
 * The pipeline's five stages, each with the second it starts at.
 *
 * Tailoring is one request (about 35 s on average) and reports no progress,
 * so these are paced to a typical run rather than read from it: each stage
 * appears in turn, is worked on, then ticks off. The last one never ticks —
 * it stays in progress until the result actually arrives, so a slow run
 * never shows everything finished while it is still going. Each stage has
 * its moment in the drawing (TailoringScene).
 */
export const TAILORING_STEPS = [
  { label: "Reading the job description", at: 0, moment: "read" },
  { label: "Matching it to your experience", at: 5, moment: "match" },
  { label: "Rewriting the relevant bullets", at: 11, moment: "rewrite" },
  { label: "Fact-checking every rewrite", at: 23, moment: "check" },
  { label: "Scoring the result", at: 31, moment: "score" },
] as const;

type Step = StageStep & { moment: TailoringMoment };

/** What the screen says for each kind of run: its stages, its title and how
 * long it Usually takes. "check" is the match check before one. */
const RUNS: Record<"check" | TailorMode, { title: string; takes: string; steps: readonly Step[]; target?: TailoringTarget }> = {
  full: { title: "Tailoring your résumé", takes: "Usually 30-90 seconds", steps: TAILORING_STEPS },
  check: { title: "Checking the match", takes: "Usually 10-30 seconds", steps: TAILORING_STEPS.slice(0, 2) },
  basics: {
    title: "Updating skills and headline",
    takes: "Usually 5-20 seconds",
    target: "headline",
    steps: [
      { label: "Finding the job's key skills", at: 0, moment: "read" },
      { label: "Writing the headline", at: 3, moment: "rewrite" },
    ],
  },
  new_points: {
    title: "Writing new points",
    takes: "Usually 15-40 seconds",
    target: "new",
    steps: [
      { label: "Finding the skills to add", at: 0, moment: "match" },
      { label: "Writing a point for each", at: 4, moment: "rewrite" },
      { label: "Checking every point", at: 16, moment: "check" },
    ],
  },
};

/** While a run is being made: the résumé being worked on, and the stage it has reached. */
export function TailoringProgress({ run = "full" }: { run?: "check" | TailorMode }) {
  const { title, takes, steps, target } = RUNS[run];
  const { current } = usePacedStep(steps);
  return (
    <ProgressStage
      label={title}
      heading={title}
      className="tl-stage lg:min-h-[600px]"
      picture={<TailoringScene moment={steps[current].moment} target={target} className="w-full max-w-[340px] shrink-0 sm:w-[300px] sm:max-w-none lg:w-[430px] xl:w-[540px]" />}
      steps={steps}
      note={takes}
      failure={null}
    />
  );
}
