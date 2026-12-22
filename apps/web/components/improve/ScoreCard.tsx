"use client";
import Link from "next/link";
import { ArrowRight, CircleNotch } from "@phosphor-icons/react";
import { ScoreRing } from "@/components/ats/ScoreRing";
import { SCORE_NOTE, scoreTone } from "@/lib/ats-score";
import { STAGE_WHITE } from "@/components/ui/ProgressStage";
import { BTN_MD } from "@/components/ui/controls";

function Ring({ score, label }: { score: number | null; label: string }) {
  return (
    <div className="flex flex-col items-center gap-sm">
      <span className="rounded-full bg-white p-2 shadow-xl">
        {score === null ? (
          <span role="status" aria-label="Scoring" className="flex h-24 w-24 items-center justify-center text-on-surface-variant">
            <CircleNotch size={24} className="animate-spin motion-reduce:animate-none" />
          </span>
        ) : (
          <ScoreRing score={score} tone={scoreTone(score)} className="h-24 w-24" />
        )}
      </span>
      <span className="text-label-md font-medium text-white/85">{label}</span>
    </div>
  );
}

/** The score before and with the wording in use, and the way to keep it. */
export function ScoreCard({ before, scoredFile, after, scoreError, onRescore, summary, undone, saving, saveError, savedId, onSave }: {
  before: number;
  scoredFile: boolean;
  /** Null while it is being worked out. */
  after: number | null;
  scoreError: boolean;
  onRescore: () => void;
  /** What is in use, in a line. */
  summary: string;
  /** Why the last choice was taken back, when it was. */
  undone: string | null;
  saving: boolean;
  saveError: string | null;
  savedId: string | null;
  onSave: () => void;
}) {
  return (
    <section aria-label="ATS score" className="im-stage flex flex-col gap-lg rounded-2xl p-md text-white sm:p-lg">
      <div className="flex items-center justify-center gap-md pt-sm">
        <Ring score={before} label={scoredFile ? "Your file" : "Before"} />
        <ArrowRight size={22} weight="bold" className="mb-xl shrink-0 text-white/70" aria-hidden />
        {scoreError ? (
          <button type="button" onClick={onRescore} className={`${STAGE_WHITE} ${BTN_MD}`}>Score again</button>
        ) : (
          <Ring score={after} label="Now" />
        )}
      </div>
      <p className="text-body-md text-white/90">{summary}</p>
      {undone && <p role="status" className="rounded-lg bg-white px-3 py-sm text-label-md text-on-surface">{undone}</p>}
      {savedId ? (
        <Link href={`/studio/${savedId}`} className={`${STAGE_WHITE} ${BTN_MD}`}>Open in Builder</Link>
      ) : (
        <button type="button" onClick={onSave} disabled={saving} className={`${STAGE_WHITE} ${BTN_MD}`}>
          {saving ? "Saving…" : "Save as a new resume"}
        </button>
      )}
      {saveError && <p role="alert" className="rounded-lg bg-white px-3 py-sm text-label-md text-error">{saveError}</p>}
      <p className="text-caption font-normal text-white/75">
        {savedId ? "Saved as a new resume. " : "The original resume stays as it is. "}{SCORE_NOTE}
      </p>
    </section>
  );
}
