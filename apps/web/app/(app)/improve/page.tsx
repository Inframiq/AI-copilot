"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Resume, Subscription } from "@career-copilot/types";
import { ImproveScene } from "@/components/improve/ImproveScene";
import { ImproveProgress } from "@/components/improve/ImproveProgress";
import { ResumeSource } from "@/components/resume/ResumeSource";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Page, PageHeader } from "@/components/ui/Page";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { apiClient } from "@/lib/api-client";
import { fileUnplacedPoints } from "@/lib/career-profile-client";
import { UPLOAD_COST } from "@/lib/missing-summary";
import { PRICING } from "@/lib/pricing";
import { STANDARD_TEMPLATE } from "@/lib/resume-templates";
import { settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";

/**
 * Improve Resume (the user, 2026-12-22): a résumé in, its wording improved
 * with no job in mind. This page picks it; /improve/[runId] is the work and
 * its review, so a refresh finds it again.
 */
export default function ImprovePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Outside state: a second click lands before React has drawn the page busy.
  const busy = useRef(false);
  // A file read already, by its identity: trying again never pays to read it twice.
  const read = useRef<{ file: File; resumeId: string } | null>(null);

  const resumesQuery = useQuery<Resume[]>({ queryKey: ["resumes"], queryFn: () => apiClient.getResumes() });
  const { data: subscription } = useQuery<Subscription>(subscriptionQuery);
  const cost = subscription?.costs?.improve_resume ?? PRICING.costs.improveResume;
  const ready = usePageReady(settled(resumesQuery));

  async function upload(file: File): Promise<string> {
    if (read.current?.file === file) return read.current.resumeId;
    const resume = await apiClient.parseResumeFile(file, STANDARD_TEMPLATE);
    read.current = { file, resumeId: resume.id };
    void queryClient.invalidateQueries({ queryKey: ["resumes"] });
    fileUnplacedPoints(resume.unplaced)
      .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
      .catch(console.error);
    return resume.id;
  }

  async function start(name: string, source: File | Resume) {
    if (busy.current) return;
    busy.current = true;
    setWorking(name);
    setError(null);
    const isFile = source instanceof File;
    try {
      const { id } = await apiClient.startImprovement(isFile ? await upload(source) : source.id, isFile);
      router.push(`/improve/${id}`);
    } catch (e) {
      busy.current = false;
      setWorking(null);
      if (!isResumeLimitCancelled(e)) {
        const why = e instanceof Error && e.message ? e.message : "That didn't work. Try again.";
        setError(isFile && read.current?.file === source ? `${why} The file is saved in the list below.` : why);
      }
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    }
  }

  return (
    <Page>
      <ConnectionErrorBanner
        show={resumesQuery.isError}
        onRetry={() => void resumesQuery.refetch()}
        isRetrying={resumesQuery.isFetching}
      />
      <PageHeader
        title="Improve Resume"
        description={`Clearer wording and a better ATS score, without a job description. ${cost} credits a resume. One that hasn't changed since reopens free.`}
      />
      {!ready ? (
        <SkeletonCard lines={4} />
      ) : working !== null ? (
        <ImproveProgress name={working} reading />
      ) : (
        <ResumeSource
          resumes={resumesQuery.data ?? []}
          stage="im-stage"
          scene={(over) => <ImproveScene over={over} className="w-full" />}
          label="Improve a resume"
          release="Release to improve"
          note={`PDF up to 10 MB. Improving: ${cost} credits. ${UPLOAD_COST}`}
          heading="Or improve a saved resume"
          action="Improve"
          cost={cost}
          error={error}
          onFile={(f) => void start(f.name, f)}
          onResume={(r) => void start(r.title, r)}
        />
      )}
    </Page>
  );
}
