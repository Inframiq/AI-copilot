"use client";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Resume } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { NEW_RESUME } from "@/lib/new-resume";
import { usePageReady } from "@/lib/reveal";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Page, PageHeader } from "@/components/ui/Page";
import { NewResume, type NewResumeMode } from "@/components/resume/NewResume";
import { ResumeShelf, ResumeShelfLoading } from "@/components/resume/ResumeShelf";
import { StartChoice } from "@/components/resume/StartChoice";

const TITLE: Record<NewResumeMode, string> = {
  upload: "Upload existing resume",
  blank: "Start from scratch",
};

/**
 * Resume Builder: the saved résumés, or a new one being started. Which of
 * the two is in the address (lib/new-resume), never worked out from the
 * list: it used to follow the list, so any refresh of it - coming back from
 * the file dialog, or the upload itself adding a résumé - threw the user off
 * the upload and back here, with nothing said.
 */
export default function StudioIndexPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ResumeBuilder />
    </Suspense>
  );
}

function Loading() {
  return (
    <Page>
      <PageHeader title="Resume Builder" />
      <ResumeShelfLoading />
    </Page>
  );
}

function ResumeBuilder() {
  const queryClient = useQueryClient();
  const wanted = useSearchParams().get("new");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
    staleTime: 2 * 60 * 1000,
  });
  const resumes = useMemo(
    () => [...(resumesQuery.data ?? [])].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    [resumesQuery.data],
  );

  // The list (or the new-résumé form) and the shell appear together (lib/reveal).
  if (!usePageReady(!resumesQuery.isLoading)) return <Loading />;

  const mode = wanted === "upload" || wanted === "blank" ? wanted : null;
  const listing = wanted === null && resumes.length > 0;
  // From a form or the two ways in, back to the résumés there are; with none,
  // back to the two ways in.
  const back = resumes.length > 0 ? { label: "Your resumes", href: "/studio" } : { label: "Back", href: NEW_RESUME };

  async function handleDeleteResume(id: string) {
    if (deleteConfirm !== id) {
      setDeleteConfirm(id);
      return;
    }
    setDeleteConfirm(null);
    setError(null);
    try {
      await apiClient.deleteResume(id);
      queryClient.setQueryData<Resume[]>(["resumes"], (list) => list?.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete resume");
    }
  }

  return (
    <Page>
      <ConnectionErrorBanner
        show={resumesQuery.isError}
        onRetry={() => resumesQuery.refetch()}
        isRetrying={resumesQuery.isFetching}
      />
      <PageHeader
        title={mode ? TITLE[mode] : listing ? "Resume Builder" : "Start a new resume"}
        back={listing || busy || (!mode && resumes.length === 0) ? undefined : back}
      />
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      {mode ? (
        <NewResume key={mode} mode={mode} resumes={resumesQuery.data} onBusy={setBusy} />
      ) : listing ? (
        <ResumeShelf
          resumes={resumes}
          onDelete={handleDeleteResume}
          confirming={deleteConfirm}
          onCancelDelete={() => setDeleteConfirm(null)}
        />
      ) : (
        <StartChoice />
      )}
    </Page>
  );
}
