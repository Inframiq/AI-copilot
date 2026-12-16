"use client";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileText, WarningCircle } from "@phosphor-icons/react";
import { apiClient, ApiError } from "@/lib/api-client";
import { careerProfileQuery, settled, usePageReady } from "@/lib/reveal";
import { forgetUnsavedLetter, letterSource, unsavedLetter, useLetterCost, useWriteLetter } from "@/lib/cover-letter";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { LetterScene } from "@/components/ui/empty-scenes";
import { STAGE_WHITE } from "@/components/ui/ProgressStage";
import { FIELD } from "@/components/ui/controls";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Envelope } from "@/components/cover-letter/Envelope";
import { LetterCard } from "@/components/cover-letter/LetterCard";
import { Wording } from "@/components/cover-letter/Wording";
import type { CoverLetter, Resume, JDDetails, JobDescription } from "@career-copilot/types";

const USING = {
  tailored: "tailored for this job description.",
  job: "last used for this job description.",
  master: "your master resume.",
} as const;

export default function CoverLettersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [jdId, setJdId] = useState("");
  const [level, setLevel] = useState(50);
  const { write, writing, error } = useWriteLetter();
  const cost = useLetterCost();

  const lettersQuery = useQuery<CoverLetter[]>({
    queryKey: ["coverLetters"],
    queryFn: () => apiClient.getCoverLetters(),
  });
  const letters = lettersQuery.data ?? [];
  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
  });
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

  // The letter left before it was saved, or while it was still being
  // written: the list itself holds saved letters only.
  const [unsavedId, setUnsavedId] = useState(unsavedLetter);
  const unsavedQuery = useQuery<CoverLetter>({
    queryKey: ["coverLetter", unsavedId],
    queryFn: () => apiClient.getCoverLetter(unsavedId!),
    enabled: !!unsavedId,
    refetchInterval: (query) => (query.state.data?.status === "pending" ? 3000 : false),
    retry: (count, e) => !(e instanceof ApiError && e.status === 404) && count < 2,
  });
  const goneOrKept =
    !!unsavedQuery.data?.saved_at || (unsavedQuery.error instanceof ApiError && unsavedQuery.error.status === 404);
  useEffect(() => {
    if (!unsavedId || !goneOrKept) return;
    forgetUnsavedLetter(unsavedId);
    setUnsavedId(null);
  }, [unsavedId, goneOrKept]);
  const unsaved = unsavedId && !goneOrKept ? unsavedQuery.data : undefined;

  // The stage, the letters and the shell appear together (lib/reveal).
  const ready = usePageReady(
    settled(lettersQuery, resumesQuery, jdsQuery, profileQuery) && (!unsavedId || settled(unsavedQuery)),
  );

  // The résumé belongs to the job, so it is asked for by job: an answer for
  // one job can never be used for the next one picked.
  const detailsQuery = useQuery<JDDetails>({
    queryKey: ["jdDetails", jdId],
    queryFn: () => apiClient.getJdDetails(jdId),
    enabled: !!jdId,
  });
  const resolved = !!jdId && settled(detailsQuery);
  const source = resolved
    ? letterSource(
        detailsQuery.data,
        careerProfile?.master_resume_id,
        (id) => resumesQuery.data?.find((r) => r.id === id)?.title ?? null,
      )
    : null;
  const already = jdId ? letters.find((l) => l.jd_id === jdId) : undefined;
  const picked = jds.find((jd) => jd.id === jdId);

  async function handleDelete(letter: CoverLetter) {
    await apiClient.deleteCoverLetter(letter.id);
    forgetUnsavedLetter(letter.id);
    if (letter.id === unsavedId) setUnsavedId(null);
    queryClient.setQueryData<CoverLetter[]>(["coverLetters"], (list) => list?.filter((l) => l.id !== letter.id));
    queryClient.invalidateQueries({ queryKey: ["jdCoverLetter", letter.jd_id] });
  }

  async function handleWrite(e: React.FormEvent) {
    e.preventDefault();
    if (!source) return;
    const id = await write({ resumeId: source.id, jdId, level });
    if (id) router.push(`/cover-letters/${id}`);
  }

  const header = <PageHeader title="Cover Letters" />;

  if (!ready) {
    return (
      <Page>
        {header}
        <SkeletonCard lines={6} />
        <SkeletonCard lines={4} />
      </Page>
    );
  }

  const shown = unsaved ? [unsaved, ...letters.filter((l) => l.id !== unsaved.id)] : letters;

  return (
    <Page>
      <ConnectionErrorBanner show={connectionError} onRetry={retryAll} isRetrying={isRetrying} />

      {header}

      <section
        aria-labelledby="new-letter"
        className="cl-stage grid grid-cols-1 items-center gap-lg overflow-hidden rounded-2xl p-md text-white sm:p-xl lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-xxl lg:py-12"
      >
        <div className="flex min-w-0 flex-col gap-md max-lg:order-2">
          <h2
            id="new-letter"
            className="font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[34px] lg:text-[42px]"
          >
            {jds.length > 0 ? "Pick the job" : "Start with a job"}
          </h2>
          {jds.length === 0 ? (
            <>
              <p className="text-body-md text-white/80">A letter is written for a saved job.</p>
              <Link href="/jd" className={`${STAGE_WHITE} h-11 w-fit px-md text-label-md`}>
                Analyze a job description
              </Link>
            </>
          ) : (
            <form onSubmit={handleWrite} className="flex min-w-0 flex-col gap-md lg:max-w-[30rem]">
              <div className="flex min-w-0 flex-col gap-xs">
                <label htmlFor="jd-select" className="text-label-md font-medium text-white">Job Description</label>
                <select
                  id="jd-select"
                  value={jdId}
                  onChange={(e) => setJdId(e.target.value)}
                  className={`${FIELD} select-field h-11 w-full min-w-0 cursor-pointer pl-3`}
                >
                  <option value="">Select a job description…</option>
                  {jds.map((jd) => (
                    <option key={jd.id} value={jd.id}>{jd.company_name ? `${jd.title} - ${jd.company_name}` : jd.title}</option>
                  ))}
                </select>
                {source && (
                  <p className="flex items-start gap-xs text-body-sm text-white/85">
                    <FileText size={16} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      Using <span className="font-semibold text-white">{source.title ?? "resume"}</span> - {USING[source.kind]}
                    </span>
                  </p>
                )}
                {resolved && !source && (
                  <p role="alert" className="flex items-start gap-xs text-body-sm text-white">
                    <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0 text-[#ffb4a8]" />
                    <span>
                      No resume is linked to this job description or your profile yet. Save a tailored resume for this
                      job, or <Link href="/profile" className="font-semibold underline">set a master resume in Profile</Link>.
                    </span>
                  </p>
                )}
                {already && (
                  <p className="text-body-sm text-white/85">
                    This job has a saved letter.{" "}
                    <Link href={`/cover-letters/${already.id}`} className="font-semibold text-white underline">Open it</Link>
                  </p>
                )}
              </div>
              <Wording value={level} onChange={setLevel} onStage />
              <button type="submit" disabled={!source || writing} className={`${STAGE_WHITE} h-11 px-md text-label-md`}>
                {writing ? "Starting…" : `Write cover letter · ${cost}`}
              </button>
              {error && <p role="alert" className="text-body-sm font-medium text-white">{error}</p>}
            </form>
          )}
        </div>
        <div className="grid grid-cols-1 place-items-center max-lg:px-md">
          <Envelope from={careerProfile?.contact?.name} to={picked?.company_name} role={picked?.title} />
        </div>
      </section>

      {shown.length === 0 ? (
        <Panel title="Your letters">
          <EmptyStage scene={<LetterScene />} tone="air" title="No cover letters yet">
            Letters are kept here, each in an envelope for its job.
          </EmptyStage>
        </Panel>
      ) : (
        <section aria-labelledby="letters-title" className="flex min-w-0 flex-col">
          <h2 id="letters-title" className="mb-3 flex items-baseline gap-sm text-headline-md text-on-surface">
            Your letters
            <span className="tabular text-label-md font-normal text-on-surface-variant">{shown.length}</span>
          </h2>
          <ul className="grid grid-cols-2 gap-sm sm:gap-3 md:grid-cols-3 xl:grid-cols-4 3xl:grid-cols-5">
            {shown.map((letter) => {
              const jd = jds.find((j) => j.id === letter.jd_id);
              // The job it was written for, without saying the letter's own name again.
              const about = jd && [jd.title === letter.title ? null : jd.title, jd.company_name].filter(Boolean).join(" at ");
              return (
                <LetterCard
                  key={letter.id}
                  letter={letter}
                  about={about}
                  unsaved={letter === unsaved}
                  onDelete={() => handleDelete(letter)}
                />
              );
            })}
          </ul>
        </section>
      )}
    </Page>
  );
}
