"use client";
import { useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { BTN_DANGER, BTN_ICON, BTN_MD, BTN_QUIET, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";

/**
 * Deleting a letter cannot be undone, so it takes two clicks: Delete, then
 * a plain "Delete this letter?" with Delete and Cancel in place.
 *
 * `compact` is the icon-only form for a card in the list.
 */
export function DeleteLetter({
  onDelete,
  compact = false,
}: {
  onDelete: () => Promise<void>;
  compact?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete the letter.");
      setDeleting(false);
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label="Delete letter"
        title="Delete letter"
        className={
          compact
            ? `${BTN_ICON} hover:text-error`
            : `${BTN_SECONDARY} ${BTN_MD} hover:text-error`
        }
      >
        <Trash size={16} />
        {!compact && "Delete"}
      </button>
    );
  }

  return (
    <div role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-xs">
      <span className={`text-label-sm text-on-surface ${compact ? "basis-full" : ""}`}>Delete this letter?</span>
      <button
        type="button"
        onClick={confirm}
        disabled={deleting}
        className={`${BTN_DANGER} ${BTN_SM}`}
      >
        {deleting ? "Deleting…" : "Delete"}
      </button>
      <button
        type="button"
        onClick={() => { setConfirming(false); setError(null); }}
        disabled={deleting}
        className={`${BTN_QUIET} ${BTN_SM}`}
      >
        Cancel
      </button>
      {error && <span role="alert" className="basis-full text-caption text-error">{error}</span>}
    </div>
  );
}
