"use client";
import { useRef, useState } from "react";
import { ArrowRight, UploadSimple } from "@phosphor-icons/react";
import type { Resume } from "@career-copilot/types";
import { BTN_MD, BTN_PRIMARY, ROW } from "@/components/ui/controls";
import { Panel } from "@/components/ui/Page";
import { PageThumb } from "@/components/ui/PageThumb";
import { GlyphTile } from "@/components/ui/glyphs";
import { formatDate } from "@/lib/format-date";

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
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        className={`flex flex-col items-center gap-xs rounded-2xl border border-dashed px-md py-xl text-center transition-colors sm:py-xxl ${
          over ? "border-primary bg-primary-fixed/50" : "border-primary-fixed-dim bg-tint"
        }`}
      >
        <GlyphTile className="mb-xs text-primary"><UploadSimple size={24} /></GlyphTile>
        <p className="mt-xs text-headline-md text-on-surface">
          <span className="sm:hidden">Upload your resume</span>
          <span className="hidden sm:inline">{over ? "Release to check" : "Drop your resume here"}</span>
        </p>
        <p className="text-body-sm text-on-surface-variant">PDF up to 10 MB, {cost} credits. The file isn&apos;t stored.</p>
        <button type="button" onClick={() => input.current?.click()} className={`${BTN_PRIMARY} ${BTN_MD} mt-md`}>
          <span className="sm:hidden">Browse</span>
          <span className="hidden sm:inline">Choose a PDF</span>
        </button>
      </div>
      {problem && <p role="alert" className="text-body-sm text-error">{problem}</p>}

      {resumes.length > 0 && (
        <Panel flush title="Or check a saved resume" aside={`${cost} credits`} className="mt-sm">
          <ul className="divide-y divide-line">
            {resumes.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => { setRefused(null); onResume(r); }}
                  className={`group flex min-h-[68px] w-full items-center gap-3 px-md py-sm text-left sm:px-lg ${ROW}`}
                >
                  <PageThumb accent={r.is_master} className="max-2xs:hidden" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label-md font-semibold text-on-surface">{r.title}</span>
                    <span className="block truncate text-caption font-normal text-on-surface-variant">Edited {formatDate(r.updated_at)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-xs text-label-sm text-on-surface-variant transition-colors duration-150 group-hover:text-primary">
                    Check{" "}
                    <ArrowRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
