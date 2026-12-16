"use client";
import { useCallback, useEffect } from "react";
import { commitActiveEdit } from "@/lib/commit-active-edit";
import { useSaveBeforeUnload } from "@/lib/use-leave-warning";
import { useNotice } from "@/lib/use-notice";
import { useResumeStore } from "@/stores/resume-store";

function saveEditsNow() {
  useResumeStore.getState().saveNow().catch(() => {});
}

/**
 * Edits autosave after a pause. Leaving in that pause dropped them, two ways:
 * closing or refreshing the page (saved at once, and the browser asks), and
 * going to a page that loads another résumé into the store, whose content
 * the queued save then wrote instead. For every page that edits a résumé.
 */
export function useSavedOnLeave(resumeId: string): void {
  const unsaved = useResumeStore((s) => s.draftJdId === null && s.isDirty);
  useSaveBeforeUnload(unsaved, saveEditsNow);
  useEffect(
    () => () => {
      const s = useResumeStore.getState();
      if (s.resumeId === resumeId && s.isDirty && !s.draftJdId) saveEditsNow();
    },
    [resumeId],
  );
}

/**
 * Save Resume: writes whatever the server doesn't hold yet into this same
 * résumé, and says it is saved. A save that fails says why through the
 * store's saveError, which each page shows.
 *
 * `notice` is what was just done, in words, for a few seconds.
 */
export function useResumeSave() {
  const { notice, say, clear } = useNotice();
  const save = useCallback(async () => {
    commitActiveEdit();
    const { isDirty, isSaving, saveNow } = useResumeStore.getState();
    try {
      if (isDirty || isSaving) await saveNow();
      say("Resume saved successfully");
    } catch {
      clear();
    }
  }, [say, clear]);

  return { notice, say, save };
}
