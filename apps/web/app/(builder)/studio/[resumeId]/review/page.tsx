"use client";
import { BTN_MD, BTN_PRIMARY } from "@/components/ui/controls";
import { use, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleNotch, WarningCircle } from "@phosphor-icons/react";
import { ReviewShell } from "@/components/builder/ReviewShell";
import { CanvasNotice } from "@/components/studio/CanvasNotice";
import { useResumeStore } from "@/stores/resume-store";
import { useHydratedResume } from "@/lib/use-hydrated-resume";
import { analyzerPath, useTailoringStore } from "@/stores/tailoring-store";
import { apiClient } from "@/lib/api-client";
import type { JobDescription } from "@career-copilot/types";

/**
 * The JD path's first stop: JD Analyzer → here → Studio.
 *
 * Tailoring runs on arrival. Pressing "Tailor Resume" on the analyzer is the
 * decision; making the user press a second button here to actually spend the
 * credit was the old flow's worst seam.
 *
 * Only that press does: opened any other way (a refresh, the browser's Back
 * and Forward) the page picks up the run there is. `?job=` is what a refresh
 * has left to find it by.
 */
export default function StudioReviewPage({
  params,
}: {
  params: Promise<{ resumeId: string }>;
}) {
  const { resumeId } = use(params);
  const router = useRouter();
  const jdId = useTailoringStore((s) => s.jdId);
  const jdText = useTailoringStore((s) => s.jdText);
  const pendingContent = useTailoringStore((s) => s.pendingContent);
  const hasJdContext = !!jdId || !!jdText.trim();

  const searchParams = useSearchParams();
  const jobParam = searchParams.get("job");
  useEffect(() => {
    if (!jdId || jdId === jobParam) return;
    const params = new URLSearchParams(window.location.search);
    params.set("job", jdId);
    window.history.replaceState(null, "", `?${params}`);
  }, [jdId, jobParam]);
  const jobQuery = useQuery<JobDescription>({
    queryKey: ["jd", jobParam],
    queryFn: () => apiClient.getJd(jobParam!),
    enabled: !!jobParam && !hasJdContext,
  });
  const findingJob = !hasJdContext && !!jobParam && jobQuery.isPending;
  const refreshedJob = hasJdContext ? undefined : jobQuery.data;
  useEffect(() => {
    if (!refreshedJob) return;
    const store = useTailoringStore.getState();
    store.setJd(refreshedJob.id, refreshedJob.raw_text);
    store.setCompanyName(refreshedJob.company_name ?? "");
  }, [refreshedJob]);

  // The analyzer never loads the résumé into resume-store, so this page is
  // usually the first that needs it. The review diffs tailored bullets
  // against it, and runTailoring seeds its decisions from it — without it the
  // review lists nothing and Apply has nothing to merge into.
  //
  // allowDraft, with the draft discarded once on arrival instead: Apply loads
  // a draft while this page is still mounted, and letting the hook replace it
  // would wipe it before the Studio opens.
  const { isError } = useHydratedResume(resumeId, { allowDraft: true });
  useEffect(() => {
    // Coming back from the Studio: the review diffs against the original.
    useResumeStore.getState().discardDraft();
  }, []);
  const storeResumeId = useResumeStore((s) => s.resumeId);
  const hasContent = useResumeStore((s) => s.content !== null);
  const isDraft = useResumeStore((s) => s.draftJdId !== null);
  const resumeLoaded = storeResumeId === resumeId && hasContent && !isDraft;

  // One run per mount. Without the ref a re-render mid-flight — or React's
  // development double-invoke — would spend a second credit.
  const startedRef = useRef(false);
  // Whether that run was asked for: "Try again" asks for the same.
  const startRef = useRef(true);

  useEffect(() => {
    // No JD yet: this route is also where you paste one, so there is nothing
    // to run and nothing to redirect away from.
    if (!hasJdContext || !resumeLoaded || startedRef.current || pendingContent) return;
    startedRef.current = true;
    startRef.current = useTailoringStore.getState().tailorAsked;
    useTailoringStore.setState({ tailorAsked: false });
    useTailoringStore.getState().runTailoring(resumeId, { start: startRef.current });
  }, [hasJdContext, resumeLoaded, pendingContent, resumeId]);

  // Back from the JD's saved copy, the store still holds that copy. Reviewed
  // against it, every point would be compared with, and applied to, the
  // tailored résumé instead of the one it was made from.
  if (pendingContent && storeResumeId !== resumeId) {
    return <div className="flex-1 overflow-y-auto bg-background px-md py-xl">{isError ? (
      <CanvasNotice
        tone="problem"
        icon={<WarningCircle size={28} />}
        title="Couldn't open this review"
        detail="The résumé it was made from may have been deleted, or the connection dropped."
        action={
          <button
            type="button"
            onClick={() => router.push("/jd")}
            className={`${BTN_PRIMARY} ${BTN_MD} mt-xs`}
          >
            Back to Analyzer
          </button>
        }
      />
    ) : (
      <CanvasNotice
        tone="working"
        icon={<CircleNotch size={28} className="animate-spin" />}
        title="Opening your review"
        detail="Your choices are as you left them."
      />
    )}</div>;
  }

  if (findingJob) {
    return (
      <div className="flex-1 overflow-y-auto bg-background px-md py-xl">
        <CanvasNotice
          tone="working"
          icon={<CircleNotch size={28} className="animate-spin" />}
          title="Opening your review"
          detail="Finding the job it was made for."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-background">
      <ReviewShell
        onBack={() => router.push(jdId ? analyzerPath(useTailoringStore.getState()) : `/studio/${resumeId}`)}
        onTryAnother={() => useTailoringStore.getState().runTailoring(resumeId, { fresh: true })}
        onRetry={() => {
          // The kind of run chosen, or settled by the match check, is not
          // asked for again.
          const { tailorMode, runTailoring } = useTailoringStore.getState();
          void runTailoring(resumeId, tailorMode ? { mode: tailorMode } : { start: startRef.current });
        }}
        onChoose={(mode) => useTailoringStore.getState().runTailoring(resumeId, { mode })}
        onApply={() => {
          // commitReview has loaded the merged résumé as an unsaved draft. It
          // is deliberately not saved here: resumeId is the source (usually
          // the master), and the Studio's "Save to JD" writes a separate copy.
          router.push(`/studio/${resumeId}/preview`);
        }}
      />
    </div>
  );
}
