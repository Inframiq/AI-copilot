import type { Resume } from "@career-copilot/types";
import { ResumeSheet } from "./ResumeSheet";

/** The top of a résumé's first page, as a card's picture. It rises a little
 *  when the card (`group`) is hovered. */
export function ResumeTop({ resume }: { resume: Resume }) {
  return (
    <span
      aria-hidden
      className="relative block h-32 shrink-0 overflow-hidden border-b border-line bg-[#f3f5fb] sm:h-44"
    >
      <span className="absolute inset-x-[11%] top-4 block transition-transform duration-300 ease-out group-hover:-translate-y-1.5 motion-reduce:transition-none sm:top-6">
        <ResumeSheet resume={resume} className="rounded-md! shadow-md" />
      </span>
    </span>
  );
}
