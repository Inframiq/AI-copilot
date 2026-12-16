"use client";
import { CheckCircle, CircleNotch, FloppyDisk } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";

/**
 * The résumé's save, in the Builder and the Studio.
 *
 * "Save Resume" for a résumé of its own: edits autosave, and this writes the
 * ones still waiting now and says so. "Save to JD" on the tailoring path: it
 * links the tailored résumé to the job it was tailored for; until pressed the
 * Studio holds an unsaved draft, and after that later edits go into that
 * job's own copy.
 *
 * One button in every state, at one width. It used to swap between a status
 * line and a wider button, and the swap happened mid-click: pressing any
 * header control right after typing commits the edit (the point loses
 * focus), which turned "Saved to JD" into "Save to JD" and moved every
 * control beside it - Export went partly off a 1024px screen - before the
 * press was released, so the click was lost.
 */
export function SaveButton({
  label,
  savedLabel,
  saved,
  isSaving,
  onSave,
  className = "",
}: {
  label: string;
  savedLabel: string;
  saved: boolean;
  isSaving: boolean;
  onSave: () => void;
  className?: string;
}) {
  const shownSaved = saved && !isSaving;
  return (
    <button
      type="button"
      onClick={onSave}
      disabled={isSaving}
      aria-label={isSaving ? "Saving" : saved ? savedLabel : label}
      data-state={isSaving ? "saving" : saved ? "saved" : "unsaved"}
      className={`flex h-9 shrink-0 items-center gap-xs rounded-lg border px-sm text-label-md font-semibold transition-colors disabled:cursor-wait sm:px-md ${FOCUS_RING} ${
        shownSaved
          ? "border-transparent text-success hover:bg-success/5"
          : "border-primary/40 text-primary hover:bg-primary/5"
      } ${className}`}
    >
      {isSaving ? (
        <CircleNotch size={16} className="animate-spin" />
      ) : saved ? (
        <CheckCircle size={16} weight="fill" />
      ) : (
        <FloppyDisk size={16} />
      )}
      {/* Both labels hold the space, so the button keeps one width. */}
      <span className="hidden sm:grid" aria-hidden>
        <span className={`col-start-1 row-start-1 ${shownSaved ? "" : "invisible"}`}>{savedLabel}</span>
        <span className={`col-start-1 row-start-1 ${shownSaved ? "invisible" : ""}`}>{label}</span>
      </span>
      <span className="sm:hidden" aria-hidden>{shownSaved ? "Saved" : "Save"}</span>
    </button>
  );
}
