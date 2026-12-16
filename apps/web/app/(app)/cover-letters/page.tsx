"use client";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileText, Sparkle, WarningCircle } from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import { careerProfileQuery, settled, usePageReady } from "@/lib/reveal";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { LetterScene } from "@/components/ui/empty-scenes";
import { BTN_MD, BTN_PRIMARY, FIELD } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Envelope } from "@/components/cover-letter/Envelope";
import { LetterCard } from "@/components/cover-letter/LetterCard";
import type { CoverLetter, Resume, JobDescription } from "@career-copilot/types";

export default function CoverLettersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [jdId, setJdId] = useState("");
  // The resume to generate against is never a separate user choice — it's
  // fully derived from the selected JD (see the effect below), so there's
  // no way to pick a JD and a resume that don't actually belong together.
  const [resolvedResumeId, setResolvedResumeId] = useState<string | null>(null);
  const [resolvedReason, setResolvedReason] = useState<"tailored" | "master" | "none" | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lettersQuery = useQuery<CoverLetter[]>({
    queryKey: ["coverLetters"],
    queryFn: () => apiClient.getCoverLetters(),
  });
  const letters = lettersQuery.data ?? [];
  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
  });
  const resumes = resumesQuery.data ?? [];
  const jdsQuery = useQuery<JobDescription[]>({
    queryKey: ["jds"],
    queryFn: () => apiClient.getJds(),
  });
  const jds = jdsQuery.data ?? [];

  const connectionError =
    lettersQuery.isError || resumesQuery.isError || jdsQuery.isError;
  const isRetrying =
    lettersQuery.isFetching || resumesQuery.isFetching || jdsQuery.isFetching;
  const retryAll = () => {
    lettersQuery.refetch();
    resumesQuery.refetch();
    jdsQuery.refetch();
  };
  const profileQuery = useQuery(careerProfileQuery);
  const careerProfile = profileQuery.data;

  // The form, the letters and the shell appear together (lib/reveal).
  const ready = usePageReady(settled(lettersQuery, resumesQuery, jdsQuery, profileQuery));

  // Resolve which resume this JD actually uses — same priority order the
  // JD detail page's own cover-letter button uses: the resume already
  // tailored/saved for this exact JD (JobDescription.tailored_resume_id,
  // via GET /jd/{id}/details), falling back to the user's linked master
  // resume, and surfaced as read-only info rather than a second dropdown —
  // a separate, unlinked Resume selector was pure human-error risk (nothing
  // stopped picking a JD and a resume that don't belong together).
  useEffect(() => {
    let cancelled = false;
    if (!jdId) {
      setResolvedResumeId(null);
      setResolvedReason(null);
      return;
    }
    (async () => {
      try {
        const details = await apiClient.getJdDetails(jdId);
        if (cancelled) return;
        if (details.resume_id) {
          setResolvedResumeId(details.resume_id);
          setResolvedReason("tailored");
          return;
        }
      } catch {
        // Fall through to the master-resume default below.
      }
      if (cancelled) return;
      if (careerProfile?.master_resume_id) {
        setResolvedResumeId(careerProfile.master_resume_id);
        setResolvedReason("master");
      } else {
        setResolvedResumeId(null);
        setResolvedReason("none");
      }
    })();
    return () => { cancelled = true; };
  }, [jdId, careerProfile?.master_resume_id]);

  const resolvedResumeTitle = resumes.find((r) => r.id === resolvedResumeId)?.title ?? null;

  async function handleDelete(letter: CoverLetter) {
    await apiClient.deleteCoverLetter(letter.id);
    queryClient.setQueryData<CoverLetter[]>(["coverLetters"], (list) => list?.filter((l) => l.id !== letter.id));
    queryClient.invalidateQueries({ queryKey: ["jdCoverLetter", letter.jd_id] });
  }

  async function handleGenerate() {
    if (!resolvedResumeId || !jdId) return;
    setIsGenerating(true);
    setError(null);
    try {
      const { cover_letter_id } = await apiClient.generateCoverLetter(resolvedResumeId, jdId, 50, undefined, undefined);
      router.push(`/cover-letters/${cover_letter_id}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to generate cover letter");
      setIsGenerating(false);
    }
  }

  const picked = jds.find((jd) => jd.id === jdId);

  const header = (
    <PageHeader
      title="Cover Letters"
      description="Pick a job description - the resume it belongs to is used automatically."
    />
  );

  if (!ready) {
    return (
      <Page>
        {header}
        <SkeletonCard lines={3} />
        <SkeletonCard lines={4} />
      </Page>
    );
  }

  return (
    <Page>
      <ConnectionErrorBanner show={connectionError} onRetry={retryAll} isRetrying={isRetrying} />

      {header}

      <Panel
        title="New cover letter"
        info="The resume used is picked for you: the one already tailored for this job if there is one, otherwise your master resume from My Profile."
        bodyClassName="grid gap-md lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center lg:gap-xl"
      >
        <div className="flex min-w-0 flex-col gap-sm max-lg:order-2">
        <label htmlFor="jd-select" className="text-label-caps text-on-surface">Job Description</label>
        <div className="flex flex-col gap-sm sm:max-lg:flex-row">
          <select
            id="jd-select"
            value={jdId}
            onChange={(e) => setJdId(e.target.value)}
            className={`${FIELD} select-field h-10 w-full min-w-0 cursor-pointer pl-3 sm:max-lg:flex-1`}
          >
            <option value="">Select a job description…</option>
            {jds.map((jd) => (
              <option key={jd.id} value={jd.id}>{jd.company_name ? `${jd.title} - ${jd.company_name}` : jd.title}</option>
            ))}
          </select>
          <button
            onClick={handleGenerate}
            disabled={!resolvedResumeId || !jdId || isGenerating}
            className={`${BTN_PRIMARY} ${BTN_MD}`}
          >
            <Sparkle size={18} className={isGenerating ? "animate-pulse" : ""} />
            {isGenerating ? "Generating…" : "Generate Cover Letter"}
          </button>
        </div>

        {jds.length === 0 && (
          <p className="text-body-sm text-on-surface-variant">
            A letter is written for a saved job.{" "}
            <Link href="/jd" className={`rounded-sm font-medium text-primary hover:underline ${FOCUS_RING}`}>Analyze a job description</Link> first.
          </p>
        )}
        {jdId && resolvedReason === "none" && (
          <p className="flex items-start gap-xs text-body-sm text-error">
            <WarningCircle size={16} className="mt-0.5 shrink-0" />
            No resume is linked to this job description or your profile yet - save a tailored resume for
            this JD, or set a master resume in Profile, before generating a cover letter.
          </p>
        )}
        {jdId && resolvedResumeId && (
          <p className="flex items-start gap-xs text-body-sm text-on-surface-variant">
            <FileText size={16} className="mt-0.5 shrink-0" />
            <span>
              Using <span className="font-medium text-on-surface">{resolvedResumeTitle ?? "resume"}</span>
              {resolvedReason === "tailored" ? " - tailored for this job description." : " - your master resume."}
            </span>
          </p>
        )}

        {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
        </div>
        <Envelope from={careerProfile?.contact?.name} to={picked?.company_name} role={picked?.title} />
      </Panel>

      {letters.length === 0 ? (
        <Panel title="Your letters">
          <EmptyStage scene={<LetterScene />} tone="air" title="No cover letters yet">
            {jds.length > 0
              ? "Pick a job description above to generate your first one."
              : "Letters are kept here, each in an envelope for its job."}
          </EmptyStage>
        </Panel>
      ) : (
        <section aria-labelledby="letters-title" className="flex min-w-0 flex-col">
          <h2 id="letters-title" className="mb-3 flex items-baseline gap-sm text-headline-md text-on-surface">
            Your letters
            <span className="tabular text-label-md font-normal text-on-surface-variant">{letters.length}</span>
          </h2>
          <ul className="grid grid-cols-2 gap-sm sm:gap-3 md:grid-cols-3 xl:grid-cols-4 3xl:grid-cols-5">
            {letters.map((letter) => {
              const jd = jds.find((j) => j.id === letter.jd_id);
              // The job it was written for, without saying the letter's own name again.
              const about = jd && [jd.title === letter.title ? null : jd.title, jd.company_name].filter(Boolean).join(" at ");
              return <LetterCard key={letter.id} letter={letter} about={about} onDelete={() => handleDelete(letter)} />;
            })}
          </ul>
        </section>
      )}
    </Page>
  );
}
