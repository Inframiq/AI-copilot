"use client";
import type { TailorMode } from "@career-copilot/types";
import { ProgressStage, usePacedStep, type StageStep } from "@/components/ui/ProgressStage";
import { TailorScene, type TailorMoment } from "./TailorScene";

/**
 * The pipeline's five stages, each with the second it starts at.
 *
 * Tailoring is one request (about 35 s on average) and reports no progress,
 * so these are paced to a typical run rather than read from it: each stage
 * appears in turn, is worked on, then ticks off. The last one never ticks —
 * it stays in progress until the result actually arrives, so a slow run
 * never shows everything finished while it is still going. Each stage has
 * its moment in the drawing (TailorScene).
 */
export const TAILORING_STEPS = [
  { label: "Reading the job description", at: 0, moment: "read" },
  { label: "Matching it to your experience", at: 5, moment: "measure" },
  { label: "Rewriting the relevant bullets", at: 11, moment: "stitch" },
  { label: "Fact-checking every rewrite", at: 23, moment: "check" },
  { label: "Scoring the result", at: 31, moment: "score" },
] as const;

type Step = StageStep & { moment: TailorMoment };

/** What the screen says for each kind of run: its stages, its title and how
 * long it Usually takes. "check" is the match check before one. */
const RUNS: Record<"check" | TailorMode, { title: string; takes: string; steps: readonly Step[] }> = {
  full: { title: "Tailoring your résumé", takes: "Usually 30-90 seconds", steps: TAILORING_STEPS },
  check: { title: "Checking the match", takes: "Usually 10-30 seconds", steps: TAILORING_STEPS.slice(0, 2) },
  basics: {
    title: "Updating skills and headline",
    takes: "Usually 5-20 seconds",
    steps: [
      { label: "Finding the skills the job asks for", at: 0, moment: "read" },
      { label: "Writing the headline", at: 3, moment: "stitch" },
    ],
  },
  new_points: {
    title: "Writing new points",
    takes: "Usually 15-40 seconds",
    steps: [
      { label: "Finding what the résumé doesn't show", at: 0, moment: "measure" },
      { label: "Writing a point for each", at: 4, moment: "stitch" },
      { label: "Checking every point", at: 16, moment: "check" },
    ],
  },
};

/** While a run is being made: the tailor at work, and the stage it has reached. */
export function TailoringProgress({ run = "full" }: { run?: "check" | TailorMode }) {
  const { title, takes, steps } = RUNS[run];
  const { current } = usePacedStep(steps);
  return (
    <ProgressStage
      label={title}
      heading={title}
      className="tl-stage lg:min-h-[600px]"
      picture={<TailorScene moment={steps[current].moment} className="h-auto w-[min(270px,68vw)] shrink-0 sm:w-[300px] lg:w-[430px]" />}
      steps={steps}
      note={takes}
      failure={null}
    />
  );
}
