"use client";
import { useRef, useState } from "react";
import { CircleNotch, FileText, UploadSimple } from "@phosphor-icons/react";
import type { Resume } from "@career-copilot/types";
import { FOCUS_RING } from "@/lib/focus";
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
  checking,
  cost,
  error,
  onFile,
  onResume,
}: {
  resumes: Resume[];
  /** What is being checked now: its name, or null. */
  checking: string | null;
  /** Credits one check costs. */
  cost: number;
  error: string | null;
  onFile: (file: File) => void;
  onResume: (resume: Resume) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const busy = checking !== null;
  const problem = refused ?? error;

  function take(f: File | undefined) {
    if (!f || busy) return;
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
        className={`rounded-2xl border-2 border-dashed p-lg sm:py-xl transition-colors ${
          over ? "border-primary bg-primary/5" : "border-outline-variant/50 bg-surface-container-lowest"
        }`}
      >
        {busy ? (
          <div role="status" className="flex items-center justify-center gap-md py-sm">
            <CircleNotch size={28} className="shrink-0 animate-spin text-primary" />
            <div className="min-w-0">
              <p className="truncate text-label-lg font-semibold text-on-surface">Checking {checking}</p>
              <p className="text-body-sm text-on-surface-variant">Reading it the way an ATS does.</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-md sm:justify-center sm:gap-lg">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:h-14 sm:w-14">
              <UploadSimple size={26} />
            </div>
            <div className="min-w-0 flex-1 sm:flex-none">
              <p className="text-label-lg font-semibold text-on-surface">
                <span className="sm:hidden">Upload your resume</span>
                <span className="hidden sm:inline">{over ? "Release to check" : "Drop your resume here"}</span>
              </p>
              <p className="text-body-sm text-on-surface-variant">PDF up to 10 MB, {cost} credits. The file isn&apos;t stored.</p>
            </div>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={`shrink-0 rounded-xl bg-primary px-md py-sm text-label-md text-on-primary shadow-md transition-all hover:shadow-lg active:scale-95 sm:px-lg ${FOCUS_RING}`}
            >
              <span className="sm:hidden">Browse</span>
              <span className="hidden sm:inline">Choose a PDF</span>
            </button>
          </div>
        )}
      </div>
      {problem && !busy && <p role="alert" className="text-body-sm text-error">{problem}</p>}

      {resumes.length > 0 && (
        <section aria-labelledby="saved-to-check" className="flex flex-col gap-sm">
          <h2 id="saved-to-check" className="text-label-md text-on-surface-variant">Or check a resume saved in KripaX, {cost} credits</h2>
          <ul className="grid grid-cols-2 gap-sm lg:grid-cols-3">
            {resumes.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { setRefused(null); onResume(r); }}
                  className={`flex h-full w-full items-center gap-sm rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-sm text-left transition-colors hover:border-primary/50 disabled:opacity-60 sm:p-md ${FOCUS_RING}`}
                >
                  <FileText size={20} className="shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block truncate text-label-md text-on-surface">{r.title}</span>
                    <span className="block truncate text-caption text-on-surface-variant">Edited {formatDate(r.updated_at)}</span>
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
