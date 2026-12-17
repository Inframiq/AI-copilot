"use client";
import Link from "next/link";
import { BTN_MD } from "@/components/ui/controls";
import { ProgressStage, STAGE_OUTLINE, STAGE_WHITE } from "@/components/ui/ProgressStage";

/** Paced to a typical run: the set comes back in one piece, so these are
 * shown in turn and the last stays open until it does. */
const STEPS = [
  { label: "Reading the job", at: 0 },
  { label: "Writing the questions", at: 5 },
  { label: "Writing how to answer each", at: 16 },
  { label: "Adding the follow-ups", at: 30 },
] as const;

/** The Interview Center while a job's first set is made, and when that
 * fails. */
export function QuestionsWriting({
  title,
  failure,
}: {
  /** The job's. */
  title: string;
  failure: { message: string; cost: number; jobHref: string; onRetry: () => void } | null;
}) {
  return (
    <ProgressStage
      label={failure ? "Interview questions not made" : "Making your interview questions"}
      heading={title}
      className="iq-stage"
      picture={<Cards writing={!failure} />}
      steps={STEPS}
      note="You can leave this page. The questions will be here when they're ready."
      failure={
        failure && {
          title: "The questions couldn't be made",
          // The server's own words open with the heading, for where there is none.
          message: failure.message.replace(/^The questions couldn't be made\.\s*/, ""),
          actions: (
            <>
              <button type="button" onClick={failure.onRetry} className={`${STAGE_WHITE} ${BTN_MD}`}>
                Try again · {failure.cost} credits
              </button>
              <Link href={failure.jobHref} className={`${STAGE_OUTLINE} ${BTN_MD}`}>
                Open the job
              </Link>
            </>
          ),
        }
      }
    />
  );
}

// The question, then the answer under it.
const LINES = [
  { w: "92%", tall: true }, { w: "64%", tall: true },
  { w: "96%", gapBefore: true }, { w: "88%" }, { w: "94%" }, { w: "58%" },
  { w: "90%", gapBefore: true }, { w: "72%" },
];

/** A stack of question cards, the top one filling in line by line. */
function Cards({ writing }: { writing: boolean }) {
  return (
    <div aria-hidden className="relative aspect-[5/6] w-[190px] shrink-0 sm:w-[240px] lg:w-[290px]">
      <div className="absolute inset-x-[6%] inset-y-[5%] rotate-[9deg] rounded-2xl bg-[#f3b98d]" />
      <div className="absolute inset-x-[6%] inset-y-[5%] rotate-[4deg] rounded-2xl bg-[#fbe3d0] shadow-lg" />
      <div className="absolute inset-x-[6%] inset-y-[5%] -rotate-1 rounded-2xl bg-white px-[9%] pt-[10%] shadow-2xl">
        <span className="mb-[9%] flex h-9 w-9 items-center justify-center rounded-full bg-[#d4661a] font-display text-[20px] font-semibold text-white lg:h-11 lg:w-11 lg:text-[24px]">
          ?
        </span>
        {LINES.map((line, i) => (
          <span
            key={i}
            className={`block rounded-full ${line.tall ? "h-[8px] bg-on-primary-fixed/80 lg:h-[9px]" : "h-[5px] bg-on-surface/15 lg:h-1.5"} ${
              line.gapBefore ? "mt-4 lg:mt-5" : "mt-1.5 lg:mt-2"
            } ${writing ? "cl-line" : ""}`}
            style={{ width: line.w, animationDelay: `${i * 0.5}s` }}
          />
        ))}
      </div>
    </div>
  );
}
