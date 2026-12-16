"use client";
import Link from "next/link";
import { BTN_MD } from "@/components/ui/controls";
import { ProgressStage, STAGE_OUTLINE, STAGE_WHITE } from "@/components/ui/ProgressStage";

/**
 * Paced to a typical run: the letter comes back in one piece with no progress
 * of its own, so these are shown in turn and the last stays open until the
 * letter actually arrives.
 */
export const LETTER_STEPS = [
  { label: "Reading the job", at: 0 },
  { label: "Picking your strongest points", at: 4 },
  { label: "Writing the letter", at: 9 },
  { label: "Polishing the wording", at: 16 },
] as const;

// The page being written: greeting, three short paragraphs, sign-off.
// Widths vary so it reads as prose, not a progress bar.
const LINES: { w: string; gapBefore?: boolean }[] = [
  { w: "38%" },
  { w: "96%", gapBefore: true }, { w: "92%" }, { w: "64%" },
  { w: "94%", gapBefore: true }, { w: "98%" }, { w: "88%" }, { w: "52%" },
  { w: "90%", gapBefore: true }, { w: "70%" },
];

/** The whole page while a letter is written, and when that fails. */
export function CoverLetterWriting({
  name,
  failed = false,
  retry,
}: {
  /** The letter's name, after its job. */
  name: string;
  failed?: boolean;
  /** Null when there is no résumé left to write it from. */
  retry: { cost: string; busy: boolean; error: string | null; onClick: () => void } | null;
}) {
  return (
    <ProgressStage
      label={failed ? "Cover letter not written" : "Writing your cover letter"}
      heading={name}
      className="cl-stage"
      picture={<OpenEnvelope writing={!failed} />}
      steps={LETTER_STEPS}
      note="You can leave this page. The letter will be under Cover Letters."
      failure={
        failed
          ? {
              title: "The letter couldn't be written",
              message: retry
                ? retry.error ?? "The credits it used were returned."
                : "The credits it used were returned. The resume it was written from has been deleted.",
              actions: (
                <>
                  {retry && (
                    <button type="button" onClick={retry.onClick} disabled={retry.busy} className={`${STAGE_WHITE} ${BTN_MD}`}>
                      {retry.busy ? "Starting..." : `Try again · ${retry.cost}`}
                    </button>
                  )}
                  <Link href="/cover-letters" className={`${STAGE_OUTLINE} ${BTN_MD}`}>
                    Back to Cover Letters
                  </Link>
                </>
              ),
            }
          : null
      }
    />
  );
}

/** A page filling in line by line, half out of the envelope it is for. */
function OpenEnvelope({ writing }: { writing: boolean }) {
  return (
    <div aria-hidden className="relative aspect-[5/6] w-[190px] shrink-0 sm:w-[240px] lg:w-[300px]">
      {/* The open flap, then the page, then the pocket over its foot. */}
      <div className="absolute inset-x-0 bottom-[42%] h-[26%] bg-[#e7b9cd] [clip-path:polygon(0_100%,50%_0,100%_100%)]" />
      <div className="absolute inset-x-[9%] bottom-[12%] top-0 flex flex-col rounded-lg bg-white px-[8%] pt-[9%] shadow-2xl">
        {LINES.map((line, i) => (
          <span
            key={i}
            className={`block h-[5px] rounded-full bg-on-surface/15 lg:h-1.5 ${line.gapBefore ? "mt-3 lg:mt-4" : "mt-1.5 first:mt-0 lg:mt-2"} ${
              writing ? "cl-line" : ""
            }`}
            style={{ width: line.w, animationDelay: `${i * 0.45}s` }}
          />
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[42%] drop-shadow-[0_-6px_14px_rgb(11_31_92/0.28)]">
        <div className="h-full rounded-b-xl bg-[#fbeaf1] [clip-path:polygon(0_0,50%_46%,100%_0,100%_100%,0_100%)]">
          <span className="absolute inset-x-0 bottom-0 h-2 rounded-b-xl bg-[repeating-linear-gradient(115deg,#2952ff_0_16px,#fff_16px_26px,#f0705a_26px_42px,#fff_42px_52px)]" />
        </div>
      </div>
    </div>
  );
}
