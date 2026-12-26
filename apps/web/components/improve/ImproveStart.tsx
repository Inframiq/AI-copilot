"use client";
import { UploadSimple } from "@phosphor-icons/react";
import type { Resume } from "@career-copilot/types";
import { SavedResumes, useResumeFile } from "@/components/resume/ResumeSource";
import { FOCUS_RING } from "@/lib/focus";
import { LineEdits } from "./LineEdits";

/**
 * Where Improve Resume starts: a résumé page being edited, and the upload
 * beside it. Its own opening, not the ATS Checker's upload card in another
 * colour (the user, 2026-12-26). On a phone the upload comes first.
 */
export function ImproveStart({ resumes, note, cost, error, onFile, onResume }: {
  resumes: Resume[];
  note: string;
  /** Credits one résumé takes. */
  cost: number;
  error: string | null;
  onFile: (file: File) => void;
  onResume: (resume: Resume) => void;
}) {
  const file = useResumeFile(onFile);
  const problem = file.refused ?? error;

  return (
    <div className="flex flex-col gap-md">
      {file.input}
      <section
        aria-label="Improve a resume"
        {...file.drop}
        className={`im-start grid grid-cols-1 overflow-hidden rounded-2xl px-md text-white transition-shadow sm:px-xl lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-x-xl ${
          file.over ? "ring-4 ring-[#0f968e]/50" : ""
        }`}
      >
        <div className="flex flex-col items-start justify-center py-lg sm:py-xl lg:order-2">
          <h2 className="text-balance font-display text-[30px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[38px] xl:text-[44px]">
            {file.over ? "Release to improve" : "Make every line stronger"}
          </h2>
          <p className="mt-sm text-body-md text-white/85">Same facts, better wording. Keep or undo each change.</p>
          <button
            type="button"
            onClick={file.browse}
            className={`mt-lg inline-flex h-12 items-center gap-sm whitespace-nowrap rounded-xl bg-white px-lg text-label-md font-semibold text-[#07504b] transition-colors hover:bg-[#e3f5f3] ${FOCUS_RING}`}
          >
            <UploadSimple size={18} weight="bold" /> Choose a PDF
          </button>
          <p className="mt-sm text-pretty text-body-sm text-white/75">{note}</p>
        </div>
        <div className="flex min-w-0 flex-col justify-end lg:order-1 lg:pt-xl">
          <LineEdits />
        </div>
      </section>
      {problem && <p role="alert" className="text-body-sm text-error">{problem}</p>}

      <SavedResumes
        resumes={resumes}
        heading="Or improve a saved resume"
        action="Improve"
        cost={cost}
        onResume={(r) => { file.clear(); onResume(r); }}
      />
    </div>
  );
}
