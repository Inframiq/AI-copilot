"use client";
import { BTN_MD, BTN_PRIMARY } from "@/components/ui/controls";
import { use, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BuilderShell } from "@/components/builder/BuilderShell";
import { PhotoPrompt } from "@/components/resume/PhotoPrompt";
import { useResumeStore } from "@/stores/resume-store";
import { useTailoringStore } from "@/stores/tailoring-store";
import { useHydratedResume } from "@/lib/use-hydrated-resume";
import { useSavedOnLeave } from "@/lib/use-resume-save";
import { apiClient } from "@/lib/api-client";
import type { Resume } from "@career-copilot/types";

export default function StudioPage({
  params,
}: {
  params: Promise<{ resumeId: string }>;
}) {
  const { resumeId } = use(params);
  const router = useRouter();
  const setPdfSignedUrl = useResumeStore((s) => s.setPdfSignedUrl);
  const pdfSignedUrl = useResumeStore((s) => s.pdfSignedUrl);
  const storeResumeId = useResumeStore((s) => s.resumeId);
  const setPreviewOpen = useResumeStore((s) => s.setPreviewOpen);
  const title = useResumeStore((s) => s.title);
  // The job this was opened from, when it was. Not the analyzer's current
  // job: that stays set after the analysis, and a résumé opened later from
  // the list then went "back" to an analysis it had nothing to do with.
  const job = useSearchParams().get("job");
  const jobQuery = job ? `job=${encodeURIComponent(job)}` : "";

  const { resume, isLoading, isError } = useHydratedResume(resumeId);
  useSavedOnLeave(resumeId);

  // A saved resume that's already had a PDF generated (e.g. opened via
  // "Open" from a JD's "Generated for This JD" card) should show that PDF
  // immediately, not present "No PDF generated yet" and make the user
  // click Generate for content that's already sitting in storage. Cheap
  // signed-URL lookup, not a re-render — runs once per resume load, right
  // after setResume above resets pdfSignedUrl to null for it.
  useEffect(() => {
    if (!resume || resume.id !== storeResumeId || pdfSignedUrl || !resume.pdf_url) return;
    let cancelled = false;
    apiClient.getLatestResumePdf(resume.id)
      .then(({ signed_url }) => {
        if (cancelled) return;
        setPdfSignedUrl(signed_url);
        // There's already something to show — open the split pane straight
        // to it instead of making the user click "Preview" for content
        // that's already sitting in storage.
        setPreviewOpen(true);
      })
      .catch(() => {}); // 404 (never generated) or a transient failure — Generate PDF still works as a fallback
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume?.id, storeResumeId]);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin mx-auto mb-md" />
          <p className="text-on-surface-variant text-body-sm">Loading resume…</p>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="text-center px-lg" style={{ maxWidth: "24rem" }}>
          <p className="text-error text-headline-md font-bold mb-sm">Failed to load resume</p>
          <p className="text-on-surface-variant text-body-sm">
            The resume could not be found or you don&apos;t have access to it.
          </p>
          <button
            onClick={() => router.push("/studio")}
            className={`${BTN_PRIMARY} ${BTN_MD} mt-lg`}
          >
            Back to Resumes
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-background relative">
      <BuilderShell
        title={title ?? resume?.title ?? "Resume"}
        backLabel={job ? "Back to job" : "Back to Resumes"}
        onBack={() => router.push(job ? `/jd/${encodeURIComponent(job)}` : "/studio")}
        onPreview={() => router.push(`/studio/${resumeId}/preview?from=builder${jobQuery && `&${jobQuery}`}`)}
        onTailor={() => {
          const tailoring = useTailoringStore.getState();
          if (tailoring.jdId || tailoring.jdText.trim()) tailoring.askToTailor();
          router.push(`/studio/${resumeId}/review`);
        }}
      />

      {/* Prompts the first time this résumé sits on a photo template with
          no photo. Also mounted on the Studio preview, where the template
          gallery is. */}
      <PhotoPrompt resumeId={resumeId} />
    </div>
  );
}
