"use client";
import { useState } from "react";
import { ArrowRight, CircleNotch } from "@phosphor-icons/react";
import type { JobDescription } from "@career-copilot/types";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { TargetCompanyField } from "@/components/tailoring/TargetCompanyField";
import { FOCUS_RING } from "@/lib/focus";

export interface TailorJob {
  name: string;
  text: string;
  company: string;
  /** A saved job this name belongs to, which the user chose to replace. */
  replaceId?: string;
}

const firstLine = (text: string) => text.trim().split("\n")[0].trim().slice(0, 120);
const INPUT =
  "w-full rounded-xl border border-outline-variant/50 bg-surface px-sm py-xs text-body-sm text-on-surface outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/30 sm:px-md sm:py-sm sm:text-body-md";

/** The job to tailor the checked résumé to: the posting, its name, and the
 * company if known. What it costs is shown before the click that spends it. */
export function TailorSheet({
  resumeName,
  jds,
  cost,
  uploadCost,
  working,
  error,
  onClose,
  onStart,
}: {
  resumeName: string;
  jds: JobDescription[];
  /** Credits one tailoring run takes. */
  cost: number;
  /** What reading the uploaded file adds, or null when it is saved already. */
  uploadCost: string | null;
  /** What is happening now, or null. */
  working: string | null;
  error: string | null;
  onClose: () => void;
  onStart: (job: TailorJob) => void;
}) {
  const [text, setText] = useState("");
  // Null until typed in: the posting's first line, as everywhere else.
  const [typedName, setTypedName] = useState<string | null>(null);
  const [company, setCompany] = useState("");
  const [conflict, setConflict] = useState<JobDescription | null>(null);
  const name = typedName ?? firstLine(text);

  function start() {
    const job = { name: name.trim(), text, company: company.trim() };
    if (!job.name || !text.trim() || working) return;
    // The same posting saved before is that job again, not a clash: the
    // server goes on with it, its history kept.
    const again = jds.some((j) => j.raw_text?.trim() === text.trim());
    const taken = again ? undefined : jds.find((j) => j.title.trim().toLowerCase() === job.name.toLowerCase());
    if (taken) setConflict(taken);
    else onStart(job);
  }

  return (
    <Sheet
      labelledBy="ats-tailor-title"
      describedBy="ats-tailor-help"
      onClose={conflict && !working ? () => setConflict(null) : onClose}
      dismissible={!working}
      wide
    >
      <SheetBody>
        {conflict ? (
          <>
            <SheetHeader
              eyebrow="Name already used"
              tone="text-error"
              titleId="ats-tailor-title"
              title={<>&ldquo;{conflict.title}&rdquo; already exists</>}
              descriptionId="ats-tailor-help"
            >
              Replacing it deletes that job and any tailoring history built on it. This can&apos;t be undone.
            </SheetHeader>
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
            <div className="flex gap-sm">
              <button
                type="button"
                onClick={() => setConflict(null)}
                disabled={!!working}
                data-autofocus
                className={`flex-1 rounded-lg border border-outline-variant/50 py-sm text-label-md text-on-surface hover:bg-surface-container disabled:opacity-50 ${FOCUS_RING}`}
              >
                Change the name
              </button>
              <button
                type="button"
                disabled={!!working}
                onClick={() => onStart({ name: name.trim(), text, company: company.trim(), replaceId: conflict.id })}
                className={`flex-1 rounded-lg bg-error py-sm text-label-md font-semibold text-on-error transition-opacity hover:opacity-90 disabled:opacity-60 ${FOCUS_RING}`}
              >
                {working ?? "Replace and tailor"}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); start(); }} className="flex flex-col gap-md">
            <SheetHeader eyebrow="Tailor to a job" titleId="ats-tailor-title" title="Paste the job description" descriptionId="ats-tailor-help">
              {resumeName} is reworded for this job. Every change is reviewed before it is saved.
            </SheetHeader>
            <div className="flex flex-col gap-xs">
              <label htmlFor="ats-jd-text" className="text-label-caps text-on-surface-variant">Job posting</label>
              <textarea
                id="ats-jd-text"
                data-autofocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={50_000}
                disabled={!!working}
                placeholder="Paste the full job posting here…"
                className={`${INPUT} min-h-[160px] resize-y leading-relaxed sm:min-h-[200px]`}
              />
            </div>
            <div className="grid grid-cols-2 gap-sm">
              {/* Level with the company field, whose label carries a pill. */}
              <div className="flex min-w-0 flex-col justify-end gap-xs">
                <label htmlFor="ats-jd-name" className="text-label-caps text-on-surface-variant">Save job as</label>
                <input
                  id="ats-jd-name"
                  value={name}
                  onChange={(e) => setTypedName(e.target.value)}
                  maxLength={255}
                  disabled={!!working}
                  placeholder="e.g. Data Analyst"
                  className={INPUT}
                />
              </div>
              <TargetCompanyField id="ats-jd-company" value={company} onChange={setCompany} />
            </div>
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
            <div className="flex items-center justify-between gap-md">
              <p className="min-w-0 text-caption text-on-surface-variant">
                Tailoring: {cost} credits.{uploadCost && ` ${uploadCost}`}
              </p>
              <button
                type="submit"
                disabled={!text.trim() || !name.trim() || !!working}
                className={`inline-flex shrink-0 items-center justify-center gap-xs rounded-lg bg-primary px-lg py-sm text-label-md font-semibold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-50 ${FOCUS_RING}`}
              >
                {working ? <CircleNotch size={16} className="animate-spin" /> : null}
                {working ?? "Tailor resume"}
                {!working && <ArrowRight size={16} />}
              </button>
            </div>
          </form>
        )}
      </SheetBody>
    </Sheet>
  );
}
