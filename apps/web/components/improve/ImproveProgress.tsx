"use client";
import Link from "next/link";
import { BTN_MD } from "@/components/ui/controls";
import { ProgressStage, STAGE_WHITE } from "@/components/ui/ProgressStage";
import { PdfPage } from "@/components/resume/PdfPage";

// Paced, not read from the work: neither request reports progress. The last
// step of each is reached only while the work is still going.
const READING = [
  { label: "Reading the resume", at: 0 },
  { label: "Scoring it as it is", at: 12 },
] as const;
const REWORDING = [
  { label: "Finding the weak points", at: 0 },
  { label: "Rewording them", at: 3 },
  { label: "Checking every fact", at: 10 },
] as const;

/** The whole page while a résumé is read, then reworded, and if that fails. */
export function ImproveProgress({ name, reading = false, failed = false }: { name: string; reading?: boolean; failed?: boolean }) {
  return (
    <ProgressStage
      label="Improving the resume"
      heading={name}
      className="im-stage"
      picture={<PdfPage scanning={!failed} run={150} className="w-[138px] rounded-lg! shadow-2xl sm:w-[200px] lg:w-[250px]" />}
      steps={reading ? READING : REWORDING}
      note={reading ? undefined : "Safe to leave. The result stays here."}
      failure={
        failed
          ? {
              title: "The resume wasn't improved",
              message: "The work stopped before it finished. The credits were returned.",
              actions: <Link href="/improve" className={`${STAGE_WHITE} ${BTN_MD}`}>Try again</Link>,
            }
          : null
      }
    />
  );
}
