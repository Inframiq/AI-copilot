"use client";
import { useRef, useState } from "react";
import { ArrowRight, UploadSimple } from "@phosphor-icons/react";
import type { Resume } from "@career-copilot/types";
import { SectionTitle } from "@/components/dashboard/SectionTitle";
import { ResumeTop } from "@/components/resume/ResumeTop";
import { CARD_LINK } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { formatDate } from "@/lib/format-date";
import { ScanScene } from "./ScanScene";

/** Same checks as the server's upload: a PDF, at most 10 MB. */
export function pdfProblem(f: File): string | null {
  if (!f.name.toLowerCase().endsWith(".pdf")) return "Only PDF files are supported. Save the resume as a PDF and upload it again.";
  if (f.size > 10 * 1024 * 1024) return "File must be smaller than 10 MB.";
  return null;
}

/** What to check: a PDF dropped or picked, or a résumé already in KripaX. */
export function AtsPicker({
  resumes,
  cost,
  error,
  onFile,
  onResume,
}: {
  resumes: Resume[];
  /** Credits one check costs. */
  cost: number;
  error: string | null;
  onFile: (file: File) => void;
  onResume: (resume: Resume) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const problem = refused ?? error;

  function take(f: File | undefined) {
    if (!f) return;
    const why = pdfProblem(f);
    setRefused(why);
    if (!why) onFile(f);
  }

  return (
    <div className="flex flex-col gap-md">
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Resume PDF"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          take(e.target.files?.[0]);
          // The same file again, once fixed, is a new check.
          e.target.value = "";
        }}
      />
      <section
        aria-label="Check a resume"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        className={`ats-stage relative isolate flex min-h-[400px] flex-col overflow-hidden rounded-2xl p-md text-white transition-shadow sm:min-h-[340px] sm:justify-center sm:p-xl ${
          over ? "ring-4 ring-primary/50" : ""
        }`}
      >
        <div className="sm:max-w-[46%]">
          <h2 className="font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[34px] lg:text-[42px]">
            <span className="sm:hidden">Upload your resume</span>
            <span className="hidden sm:inline">{over ? "Release to check" : "Drop your resume here"}</span>
          </h2>
          <p className="mt-sm text-body-md text-white/80">PDF up to 10 MB, {cost} credits. The file isn&apos;t stored.</p>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={`mt-lg inline-flex h-11 items-center gap-sm whitespace-nowrap rounded-xl bg-white px-md text-label-md font-semibold text-on-primary-fixed transition-colors hover:bg-primary-fixed ${FOCUS_RING}`}
          >
            <UploadSimple size={18} weight="bold" />
            <span className="sm:hidden">Browse</span>
            <span className="hidden sm:inline">Choose a PDF</span>
          </button>
        </div>
        <ScanScene
          over={over}
          className="pointer-events-none absolute -bottom-8 right-0 -z-10 w-[280px] sm:bottom-auto sm:right-[2%] sm:top-9 sm:w-[48%] lg:right-[4%] lg:w-[470px]"
        />
      </section>
      {problem && <p role="alert" className="text-body-sm text-error">{problem}</p>}

      {resumes.length > 0 && (
        <section aria-labelledby="saved-resumes" className="mt-sm flex min-w-0 flex-col">
          <SectionTitle id="saved-resumes" aside={<span className="text-label-md text-on-surface-variant">{cost} credits</span>}>
            Or check a saved resume
          </SectionTitle>
          <ul className="grid grid-cols-2 gap-sm sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
            {resumes.map((r) => (
              <li key={r.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => { setRefused(null); onResume(r); }}
                  className={`group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface-container-lowest text-left ${CARD_LINK}`}
                >
                  <ResumeTop resume={r} />
                  <span className="flex w-full flex-1 flex-col p-3 sm:p-md">
                    <span
                      title={r.title}
                      className="line-clamp-3 text-label-md font-semibold text-on-surface [overflow-wrap:anywhere] sm:line-clamp-2"
                    >
                      {r.title}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-xs pt-sm text-caption font-normal text-on-surface-variant">
                      <span className="whitespace-nowrap">{formatDate(r.updated_at)}</span>
                      <span className="inline-flex items-center gap-xs text-label-sm font-semibold text-primary">
                        Check
                        <ArrowRight size={14} weight="bold" className="max-2xs:hidden transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
