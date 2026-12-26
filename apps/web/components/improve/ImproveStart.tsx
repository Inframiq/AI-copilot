"use client";
import { ArrowDown, FilePdf, UploadSimple } from "@phosphor-icons/react";
import type { Resume } from "@career-copilot/types";
import { SavedResumes, useResumeFile } from "@/components/resume/ResumeSource";
import { BTN_MD, BTN_PRIMARY } from "@/components/ui/controls";

/**
 * Where Improve Resume starts: what it does, shown on one line of a résumé,
 * with the upload beside it. The ATS Checker's start is one big upload card;
 * sharing it made the two read as one tool (the user, 2026-12-26).
 *
 * The example rewords and adds nothing: no figure or fact the first line
 * doesn't have.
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
      <div {...file.drop} className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <section aria-labelledby="improve-title" className="im-stage flex min-w-0 flex-col gap-lg overflow-hidden rounded-2xl p-md text-white sm:p-xl">
          <div>
            <h2 id="improve-title" className="font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[34px] lg:text-[42px]">
              Make every line stronger
            </h2>
            <p className="mt-sm text-body-md text-white/80">Same facts, better wording. Every change is yours to keep or undo.</p>
          </div>
          <figure className="mt-auto flex flex-col" aria-label="An example line, before and after">
            <div className="rounded-xl bg-white/10 p-md">
              <p className="text-label-md font-semibold text-white/70">Before</p>
              <p className="mt-xs text-body-md text-white/85">
                Was responsible for handling customer complaints and also helped with making the weekly reports
              </p>
            </div>
            <span aria-hidden className="z-10 -my-3 ml-md grid h-9 w-9 place-items-center rounded-full bg-[#0f968e] text-white ring-4 ring-[#0d3f5f]">
              <ArrowDown size={18} weight="bold" />
            </span>
            <div className="rounded-xl bg-white p-md pt-lg text-on-surface shadow-2xl">
              <p className="text-label-md font-semibold text-[#0b6b66]">After</p>
              <p className="mt-xs text-body-lg font-medium">
                <mark className="rounded bg-[#c9ebe8] px-1 text-inherit">Handled</mark> customer complaints and{" "}
                <mark className="rounded bg-[#c9ebe8] px-1 text-inherit">helped prepare</mark> the weekly reports
              </p>
            </div>
          </figure>
        </section>

        <section
          aria-label="Improve a resume"
          className={`flex min-w-0 flex-col items-center justify-center rounded-2xl border-2 border-dashed p-lg text-center transition-colors ${
            file.over ? "border-primary bg-primary-fixed/50" : "border-outline-variant bg-surface-container-lowest"
          }`}
        >
          <FilePdf aria-hidden size={44} weight="duotone" className="text-[#0f968e]" />
          <h3 className="mt-sm text-headline-md text-on-surface">{file.over ? "Release to improve" : "Upload a resume"}</h3>
          <p className="mt-xs max-w-[17rem] text-balance text-body-sm text-on-surface-variant">{note}</p>
          <button type="button" onClick={file.browse} className={`${BTN_PRIMARY} ${BTN_MD} mt-md`}>
            <UploadSimple size={18} weight="bold" /> Choose a PDF
          </button>
          <p className="mt-sm hidden text-caption text-on-surface-variant lg:block">or drop it here</p>
        </section>
      </div>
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
