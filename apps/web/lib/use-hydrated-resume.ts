"use client";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useResumeStore } from "@/stores/resume-store";
import type { Resume } from "@career-copilot/types";

/**
 * Make sure resume-store holds this résumé, fetching it if it does not.
 *
 * Every page under /studio reads the store, but only the Builder ever filled
 * it. Open the preview link directly, or refresh on it, and the store was
 * empty — so the page reported there was nothing to preview, and going back
 * to the Builder and forward again "fixed" it. Each route that shows a
 * résumé now hydrates it, and they share this so the two cannot drift.
 */
export function useHydratedResume(
  resumeId: string,
  /** Accept an unsaved tailored draft built on this résumé as loaded. Only
   *  the Studio, which can save a draft to its JD, should: anywhere else the
   *  draft is replaced by the résumé as saved, so a page that autosaves
   *  never edits a draft whose autosave is off. */
  { allowDraft = false }: { allowDraft?: boolean } = {},
) {
  const queryClient = useQueryClient();
  const setResume = useResumeStore((s) => s.setResume);
  const storeResumeId = useResumeStore((s) => s.resumeId);
  const hasContent = useResumeStore((s) => s.content !== null);
  const isDraft = useResumeStore((s) => s.draftJdId !== null);
  // The right id with no content is still not loaded — the JD path reaches
  // the review before anything has filled the store.
  const loaded = storeResumeId === resumeId && hasContent && (allowDraft || !isDraft);
  // Nothing of this device's waits to be saved: no edit, no save queued or
  // in flight, no draft, no conflict to settle. Only then may a newer copy
  // from the server replace what the store holds.
  const settled = useResumeStore(
    (s) => !s.isDirty && !s.isSaving && s._saveTimer === null && s.draftJdId === null && s.conflictUpdatedAt === null,
  );
  const storeUpdatedAt = useResumeStore((s) => s.updatedAt);

  const { data: resume, isLoading, isError } = useQuery<Resume>({
    queryKey: ["resume", resumeId],
    queryFn: () => apiClient.getResume(resumeId),
    // Also while the store holds it, as long as nothing there is unsaved:
    // the résumé can be replaced elsewhere under the same id — the Profile
    // saves an uploaded résumé over the master — and the Builder then kept
    // showing the copy it had before.
    enabled: !!resumeId && (!loaded || settled),
    // Serve straight from the list the dashboard and studio index already hold.
    initialData: () =>
      queryClient.getQueryData<Resume[]>(["resumes"])?.find((r) => r.id === resumeId),
    staleTime: 2 * 60 * 1000,
  });

  // A copy the server saved after the one in the store, with nothing unsaved
  // here, is the résumé as it now is.
  const newer =
    loaded && settled && !!resume?.updated_at && !!storeUpdatedAt &&
    Date.parse(resume.updated_at) > Date.parse(storeUpdatedAt);

  useEffect(() => {
    // When the store holds a different résumé, or an older copy of this one
    // with nothing unsaved. Re-applying the fetched copy over unsaved edits,
    // or over the tailoring the review just wrote into it, would lose them.
    if (resume && resume.id === resumeId && (!loaded || newer)) {
      setResume(
        resume.id,
        resume.content,
        resume.template_id,
        resume.line_spacing,
        resume.paragraph_spacing,
        resume.font_choice,
        resume.accent_color,
        resume.heading_size_delta,
        resume.body_size_delta,
        resume.updated_at,
        resume.page_size,
        resume.title,
      );
    }
  }, [resume, resumeId, loaded, newer, setResume]);

  return { resume, isLoading: !loaded && isLoading, isError: !loaded && isError };
}
