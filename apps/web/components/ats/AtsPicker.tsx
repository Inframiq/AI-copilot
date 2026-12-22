"use client";
import type { Resume } from "@career-copilot/types";
import { ResumeSource } from "@/components/resume/ResumeSource";
import { ScanScene } from "./ScanScene";

/** What to check: a PDF dropped or picked, or a résumé already in KripaX. */
export function AtsPicker(props: {
  resumes: Resume[];
  /** Credits one check costs. */
  cost: number;
  error: string | null;
  onFile: (file: File) => void;
  onResume: (resume: Resume) => void;
}) {
  return (
    <ResumeSource
      {...props}
      stage="ats-stage"
      scene={(over) => <ScanScene over={over} className="w-full" />}
      label="Check a resume"
      release="Release to check"
      note={`PDF up to 10 MB, ${props.cost} credits. The file isn't stored.`}
      heading="Or check a saved resume"
      action="Check"
    />
  );
}
