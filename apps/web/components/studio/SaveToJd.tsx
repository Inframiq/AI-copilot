"use client";
import { CheckCircle, CircleNotch, FloppyDisk } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";

/**
 * The JD path's save: links the tailored résumé to the job it was tailored
 * for. Until pressed, the Studio holds an unsaved draft and nothing is
 * written anywhere — least of all over the master résumé it was built from.
 * Once saved, later edits autosave into that JD's own copy, and this reads
 * "Saved to JD" while the server holds every edit; with one still being
 * typed, waiting, being written or refused, it reads "Save to JD", and
 * pressing it writes them now.
 *
 * One button in every state, at one width. It used to swap between a status
 * line and a wider button, and the swap happened mid-click: pressing any
 * header control right after typing commits the edit (the point loses
 * focus), which turned "Saved to JD" into "Save to JD" and moved every
 * control beside it — Export went partly off a 1024px screen — before the
 * press was released, so the click was lost.
 */
export function SaveToJd({
  saved,
  isSaving,
  onSave,
}: {
  saved: boolean;
  isSaving: boolean;
  onSave: () => void;
}) {
  const label = isSaving ? "Saving" : saved ? "Saved to JD" : "Save to JD";
  return (
    <button
      type="button"
      onClick={onSave}
      disabled={isSaving}
      aria-label={label}
      data-state={isSaving ? "saving" : saved ? "saved" : "unsaved"}
      className={`flex shrink-0 items-center gap-xs rounded-xl border px-sm py-sm text-label-md transition-colors disabled:cursor-wait sm:px-md ${FOCUS_RING} ${
        saved && !isSaving
          ? "border-transparent text-success hover:bg-success/5"
          : "border-primary/40 text-primary hover:bg-primary/5"
      }`}
    >
      {isSaving ? (
        <CircleNotch size={16} className="animate-spin" />
      ) : saved ? (
        <CheckCircle size={16} weight="fill" />
      ) : (
        <FloppyDisk size={16} />
      )}
      {/* Both labels hold the space, so the button keeps one width. */}
      <span className="hidden lg:grid" aria-hidden>
        <span className={`col-start-1 row-start-1 ${saved && !isSaving ? "" : "invisible"}`}>Saved to JD</span>
        <span className={`col-start-1 row-start-1 ${saved && !isSaving ? "invisible" : ""}`}>Save to JD</span>
      </span>
    </button>
  );
}
