"use client";
import { use, useState } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError, apiClient } from "@/lib/api-client";
import { analyzeJob } from "@/lib/analyze";
import { useJobCosts } from "@/lib/use-costs";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { Marked } from "@/components/jd/MarkedPosting";
import { splitCertifications } from "@/lib/job-certifications";
import { JobSections, skillCounts } from "@/components/jd/JobSections";
import { CertificationGroup, MatchVerdict, SkillGroup } from "@/components/jd/MatchVerdict";
import { markPosting } from "@/lib/mark-posting";
import { PageThumb } from "@/components/ui/PageThumb";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { TargetCompanyField } from "@/components/tailoring/TargetCompanyField";
import { useTailoringStore } from "@/stores/tailoring-store";
import { usePrepQuestionsStore, offerPrepQuestions, useWatchPrepQuestions } from "@/stores/prep-questions-store";
import { PrepQuestionsOffer } from "@/components/interview/PrepQuestionsOffer";
import type { CareerProfile } from "@/lib/career-profile-client";
import { letterSource, useLetterCost, useWriteLetter } from "@/lib/cover-letter";
import { careerProfileQuery, settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import type { AnalyzeOut, JobDescription, Resume, JDDetails, JDCoverLetter, Subscription } from "@career-copilot/types";
import {
  CheckCircle,
  WarningCircle,
  Sparkle,
  FileText,
  Microphone,
  EnvelopeSimple,
} from "@phosphor-icons/react";
import { formatDate } from "@/lib/format-date";
import { PRICING } from "@/lib/pricing";
import { usePrepAccess } from "@/lib/prep-access";
import { openUpgrade } from "@/stores/upgrade-store";

export default function JDPage({
  params,
}: {
  params: Promise<{ jdId: string }>;
}) {
  const { jdId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isOpening, setIsOpening] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  // Prefilled only when the store's company was given for this same JD.
  const [company, setCompany] = useState(() => {
    const s = useTailoringStore.getState();
    return s.jdId === jdId ? s.companyName : "";
  });

  const setJd = useTailoringStore((s) => s.setJd);
  const setAnalysisResults = useTailoringStore((s) => s.setAnalysisResults);

  const jdQuery = useQuery<JobDescription>({
    queryKey: ["jd", jdId],
    queryFn: () => apiClient.getJd(jdId),
  });
  const jd = jdQuery.data;

  // Once the JD loads, an empty field takes the company saved for it.
  const [prefilled, setPrefilled] = useState(false);
  if (jd && !prefilled) {
    setPrefilled(true);
    if (!company && jd.company_name) setCompany(jd.company_name);
  }

  async function saveCompany(value: string) {
    const updated = await apiClient.updateJdCompany(jdId, value);
    queryClient.setQueryData(["jd", jdId], updated);
    void queryClient.invalidateQueries({ queryKey: ["jds"] });
  }

  const profileQuery = useQuery<CareerProfile | null>(careerProfileQuery);
  const careerProfile = profileQuery.data;

  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
  });
  const resumes = resumesQuery.data ?? [];

  // Everything already generated for this JD — the latest tailored resume
  // and its interview prep progress — so this page can show that work
  // instead of only ever offering to start it over.
  const jdDetailsQuery = useQuery<JDDetails>({
    queryKey: ["jdDetails", jdId],
    queryFn: () => apiClient.getJdDetails(jdId),
  });
  const jdDetails = jdDetailsQuery.data;

  const { write: writeLetter, writing: isGeneratingLetter, error: letterError } = useWriteLetter();
  const letterCost = useLetterCost();

  const coverLetterQuery = useQuery<JDCoverLetter>({
    queryKey: ["jdCoverLetter", jdId],
    queryFn: () => apiClient.getJdCoverLetter(jdId),
  });
  const coverLetter = coverLetterQuery.data;

  // The JD, its saved work and the shell appear together (lib/reveal). The
  // match analysis isn't waited for: it can be a model call, and shows its
  // own "Analyzing…".
  const ready = usePageReady(settled(jdQuery, profileQuery, resumesQuery, jdDetailsQuery, coverLetterQuery));

  async function handleGenerateCoverLetter() {
    // From the résumé tailored for this job when there is one, as on the
    // Cover Letters page. It used to be the master résumé here either way.
    const source = letterSource(jdDetails, masterResume?.id, () => null);
    if (!source) return;
    const id = await writeLetter({ resumeId: source.id, jdId });
    if (id) router.push(`/cover-letters/${id}`);
  }

  // Failed, with nothing from before to show: not the same as having none.
  const missing = (q: { data: unknown; isError: boolean }) => q.data === undefined && q.isError;
  const resumeUnknown = missing(profileQuery) || missing(resumesQuery);
  // Only show the master resume; fall back to first resume if no profile set
  const masterResume = resumeUnknown ? null : resumes.find((r) => r.id === careerProfile?.master_resume_id)
    ?? resumes[0]
    ?? null;
  const noResume = resumeUnknown ? "Your resume didn't load. Retry above." : "No resume found. Create one first.";
  const loads = [profileQuery, resumesQuery, jdDetailsQuery, coverLetterQuery];

  // The match analysis there already is for this JD and resume as it stands:
  // opening the page never runs one, which used to take a credit unasked
  // after every edit to the resume. Pressing Analyze does.
  const analysisKey = ["jdAnalysis", jdId, masterResume?.id, masterResume?.updated_at];
  const analysisQuery = useQuery<AnalyzeOut | null>({
    queryKey: analysisKey,
    queryFn: () => apiClient.getSavedAnalysis(masterResume!.id, jdId),
    enabled: !!masterResume,
    staleTime: 10 * 60 * 1000,
  });
  const analysis = analysisQuery.data ?? null;
  const costs = useJobCosts();
  const analyzing = useMutation({
    mutationKey: ["analyzeJob", jdId],
    mutationFn: () => analyzeJob(masterResume!.id, jdId, company.trim() || undefined),
    onSuccess: (result) => {
      queryClient.setQueryData(analysisKey, result);
      void queryClient.invalidateQueries({ queryKey: ["jd", jdId] });
      void queryClient.invalidateQueries({ queryKey: ["jds"] });
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["subscription"] }),
  });
  // Also one started before the page was left and come back to.
  const isAnalyzing = useIsMutating({ mutationKey: ["analyzeJob", jdId] }) > 0;

  const matchedSkills = analysis?.matched_skills ?? [];
  const missingSkills = analysis?.missing_skills ?? [];
  const sections = analysis?.sections;
  const have = splitCertifications(matchedSkills, analysis?.certifications);
  const lacked = splitCertifications(missingSkills, analysis?.certifications);

  function handleTailor() {
    if (!masterResume) {
      setTailorError(noResume);
      return;
    }
    if (!jd) {
      setTailorError("Job description not found.");
      return;
    }
    setTailorError(null);
    useTailoringStore.getState().discardPending();
    // Load JD context into the tailoring store so EditorPanel picks it up.
    setJd(jdId, jd.raw_text);
    // Also push the analysis results so the studio can display the ATS context.
    if (analysis) {
      setAnalysisResults({
        resumeId: masterResume.id,
        atsScore: analysis.ats_score,
        matchedSkills: analysis.matched_skills,
        missingSkills: analysis.missing_skills,
        certifications: analysis.certifications ?? [],
        sections: analysis.sections,
        companyKeywords: analysis.company_keywords ?? [],
      });
    }
    // After setJd, which clears it for a different JD: the review page starts
    // the run on arrival, so this is when the company has to be in the store.
    useTailoringStore.getState().setCompanyName(company.trim());
    useTailoringStore.getState().askToTailor();
    // Straight to the tailoring review, which runs the pipeline on arrival.
    // Not the Builder: its six sections are not part of this path.
    router.push(`/studio/${masterResume.id}/review`);
  }

  // Questions are made from the résumé saved to this JD, on request: the
  // Studio asks after Save to JD or Export, and "Generate questions" here
  // covers a "Not now", a JD saved before that was so, or a generation that
  // failed. Either way the same in-flight state shows here.
  useWatchPrepQuestions([{ id: jdId, title: jd?.title ?? "", questions_pending: !!jdDetails?.questions_pending }]);
  const isGeneratingQuestions = usePrepQuestionsStore((s) => jdId in s.pending);
  // Only for the price shown — the server charges what it charges.
  const { locked: prepLocked, subscription } = usePrepAccess();
  const questionsCost = subscription?.costs?.prep_questions ?? PRICING.costs.prepQuestions;
  const prepError = usePrepQuestionsStore((s) => s.errors[jdId] ?? null);
  // Asks first, with the price and balance — the same sheet as after a
  // save and in the Interview Center (it used to charge on the click).
  function handleGenerateQuestions() {
    offerPrepQuestions({ jdId, sessionId: null, title: jd?.title ?? "", asked: true });
  }

  async function handleOpen() {
    if (!masterResume) return;
    setIsOpening(true);
    // Do NOT call setJd() here — "Open" means "show me the resume I already
    // tailored," not "enter the tailoring flow for this JD." Setting jdId
    // makes EditorPanel's hasJdContext true, which collapses the content
    // editor into its JD-context "Expand to edit" state by default — so the
    // tailored resume the user just asked to open renders hidden behind a
    // collapsed header, reading as a blank/default Studio page.
    //
    // jdDetails.resume_id is the resume the user explicitly saved for this
    // JD (JobDescription.tailored_resume_id) when one exists, falling back
    // to the resume tailoring was last run against — either way, the
    // Studio page fetches that resume's real saved content itself, so no
    // separate session/content hydration is needed here.
    router.push(`/studio/${jdDetails?.resume_id ?? masterResume.id}?job=${jdId}`);
    setIsOpening(false);
  }

  // To a fixed place, never "wherever you were": the Studio's and the review's
  // own Back come here, so going back in history led round to them again.
  const back = { label: "Back to Analyzer", href: "/jd" };

  if (!ready) {
    return (
      <Page>
        <PageHeader
          back={back}
          title={<span aria-hidden className="skeleton inline-block h-[0.8em] w-72 max-w-full rounded-md" />}
          description={<span aria-hidden className="skeleton inline-block h-[0.7em] w-48 max-w-full rounded-md" />}
        />
        <div className="grid grid-cols-1 gap-section lg:grid-cols-3 lg:gap-3">
          <SkeletonCard lines={6} className="min-w-0 lg:col-span-2" />
          <SkeletonCard lines={6} className="min-w-0" />
        </div>
      </Page>
    );
  }

  // A JD that's gone (deleted, or not this user's) used to sit on
  // "Loading…" for good.
  if (jdQuery.isError) {
    return (
      <Page width="read">
        <div role="alert" className="flex flex-col items-center gap-md py-xxl text-center">
          <p className="text-body-md font-medium text-on-surface">
            {jdQuery.error instanceof ApiError && jdQuery.error.status === 404
              ? "This job description no longer exists. It may have been deleted."
              : "Couldn't load this job description. Check your connection and try again."}
          </p>
          <Link href="/jd" className={`${BTN_SECONDARY} ${BTN_MD}`}>
            Back to JD Analyzer
          </Link>
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <ConnectionErrorBanner
        show={loads.some((q) => q.isError)}
        onRetry={() => loads.forEach((q) => { if (q.isError) void q.refetch(); })}
        isRetrying={loads.some((q) => q.isError && q.isFetching)}
        message="Can't reach the server - part of this page isn't loading right now. Your data is safe."
      />
      <PageHeader
        back={back}
        title={jd?.title ?? "Loading…"}
        description={["JD Analysis", jd?.company_name, jd && formatDate(jd.created_at)].filter(Boolean).join(" · ")}
      />

      {/* What the job asks for on the left; what to do about it on the right.
          Stacked on a phone, the actions come straight after the keywords. */}
      <div className="grid grid-cols-1 gap-section lg:grid-cols-3 lg:grid-rows-[auto_1fr] lg:gap-3">
        <Panel
          className="lg:col-span-2"
          bodyClassName="gap-md"
          title="What this job asks for"
          info="Everything this job asks for, and whether the resume shows it. Tailor ranks what is missing by how much each would raise your ATS score."
        >
          {!masterResume ? (
            <p className="text-body-sm text-on-surface-variant">{noResume}</p>
          ) : isAnalyzing || analysisQuery.isPending ? (
            <p role="status" className="text-body-sm text-on-surface-variant">{isAnalyzing ? "Analyzing…" : "Loading…"}</p>
          ) : analysisQuery.isError ? (
            <div className="flex flex-col items-start gap-sm">
              <p role="alert" className="text-body-sm text-error">
                The analysis didn&apos;t load.
              </p>
              <button type="button" onClick={() => void analysisQuery.refetch()} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                Retry
              </button>
            </div>
          ) : !analysis ? (
            <div className="flex flex-col items-start gap-sm">
              <p className="text-body-sm text-on-surface-variant">
                Not analyzed with the current version of your resume.
              </p>
              {analyzing.error && <p role="alert" className="text-body-sm text-error">{analyzing.error.message}</p>}
              <button type="button" onClick={() => analyzing.mutate()} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                {`Analyze · ${costs.analyze}`}
              </button>
            </div>
          ) : !analysis.sections?.length && matchedSkills.length === 0 && missingSkills.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">No keyword data available.</p>
          ) : (
            <>
              <MatchVerdict
                score={analysis.ats_score}
                {...(sections?.length ? skillCounts(sections) : { matched: have.skills.length, missing: lacked.skills.length })}
              />
              {sections?.length ? (
                <JobSections sections={sections} />
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-md sm:grid-cols-2 sm:gap-lg">
                    <SkillGroup kind="matched" skills={have.skills} />
                    <SkillGroup kind="missing" skills={lacked.skills} />
                  </div>
                  <CertificationGroup held={have.certifications} missing={lacked.certifications} />
                </>
              )}
            </>
          )}
        </Panel>

        <div className="flex min-w-0 flex-col gap-section lg:row-span-2 lg:gap-3">
          <Panel title="Tailor for this job" bodyClassName="gap-md">
            {!masterResume ? (
              <p className="text-body-sm text-on-surface-variant">{noResume}</p>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <PageThumb accent={masterResume.is_master} />
                  <div className="min-w-0">
                    <p className="truncate text-label-md font-semibold text-on-surface">{masterResume.title}</p>
                    <p className="text-caption font-normal text-on-surface-variant">
                      Updated {formatDate(masterResume.updated_at)}
                    </p>
                  </div>
                </div>
                <TargetCompanyField id="jd-detail-company" value={company} onChange={setCompany}
                  savedValue={jd?.company_name} onSave={saveCompany} />
                {/* Tailor is this panel's single action. Opening a résumé
                    belongs beside the résumé it opens, below. */}
                <button onClick={handleTailor} className={`${BTN_PRIMARY} ${BTN_MD} w-full`}>
                  <Sparkle size={18} />
                  {`Tailor · ${analysis ? costs.tailor : costs.tailorUnchecked}`}
                </button>
              </>
            )}
            {tailorError && <p role="alert" className="text-body-sm text-error">{tailorError}</p>}
          </Panel>

          {/* The tailored resume and interview prep progress from the latest
              completed tailoring run, if any. Reads from jd_id-linked
              TailoringSession/PrepQuestion rows so this stays accurate even
              after navigating away and back. */}
          <Panel
            flush
            title="Made for this job"
            info="Your latest tailored resume, interview prep progress, and cover letter for this specific job - from your most recent Tailor run."
          >
            <ul className="divide-y divide-line">
              {!jdDetails?.session_id ? (
                <MadeRow icon={<FileText size={18} />} title="Tailored resume">
                  {missing(jdDetailsQuery)
                    ? "Couldn't load. Retry above."
                    : "No tailored resume yet - click Tailor above to generate one."}
                </MadeRow>
              ) : (
                <>
                  <MadeRow
                    icon={<FileText size={18} />}
                    title={jdDetails.resume_title ?? "Tailored resume"}
                    action={
                      <button onClick={handleOpen} disabled={isOpening} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                        Open
                      </button>
                    }
                  >
                    {jdDetails.ats_score !== null ? `${jdDetails.ats_score}% ATS match` : "Tailored"}
                    {jdDetails.session_created_at && ` · ${formatDate(jdDetails.session_created_at)}`}
                  </MadeRow>

                  <MadeRow
                    icon={<Microphone size={18} />}
                    title="Interview Practice"
                    error={prepError}
                    wide={jdDetails.questions_total === 0}
                    action={
                      prepLocked ? (
                        subscription?.status === "paused" ? null : (
                          <button onClick={openUpgrade} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                            Get Premium
                          </button>
                        )
                      ) : jdDetails.questions_total > 0 ? (
                        <button
                          onClick={() =>
                            router.push(
                              `/interview/${jdDetails.questions_session_id ?? jdDetails.session_id}?jd=${encodeURIComponent(jdId)}`,
                            )
                          }
                          className={`${BTN_SECONDARY} ${BTN_SM}`}
                        >
                          Practice
                        </button>
                      ) : jdDetails.resume_saved || isGeneratingQuestions ? (
                        <button
                          onClick={handleGenerateQuestions}
                          disabled={isGeneratingQuestions}
                          className={`${BTN_SECONDARY} ${BTN_SM}`}
                        >
                          {isGeneratingQuestions ? "Generating…" : `Generate questions · ${questionsCost} credits`}
                        </button>
                      ) : null
                    }
                  >
                    {prepLocked
                      ? "Part of Premium"
                      : jdDetails.questions_total > 0
                      ? `${jdDetails.questions_practiced} of ${jdDetails.questions_total} questions practiced`
                      : isGeneratingQuestions
                      ? "Preparing your interview questions - usually under a minute"
                      : jdDetails.resume_saved
                      ? "Questions are made from the résumé you saved for this job"
                      : "Save your tailored résumé to this job to get interview questions"}
                  </MadeRow>
                </>
              )}

              {/* Unconditional, unlike the two rows above: a letter can be
                  generated standalone before any tailoring session exists
                  for this JD. */}
              <MadeRow
                icon={<EnvelopeSimple size={18} />}
                title="Cover Letter"
                error={letterError}
                action={
                  coverLetter?.status === "completed" && coverLetter.cover_letter_id ? (
                    <button
                      onClick={() => router.push(`/cover-letters/${coverLetter.cover_letter_id}`)}
                      className={`${BTN_SECONDARY} ${BTN_SM}`}
                    >
                      Open Letter
                    </button>
                  ) : missing(coverLetterQuery) ? null : (
                    <button
                      onClick={handleGenerateCoverLetter}
                      disabled={isGeneratingLetter || !letterSource(jdDetails, masterResume?.id, () => null)}
                      className={`${BTN_SECONDARY} ${BTN_SM}`}
                    >
                      {isGeneratingLetter ? "Starting…" : `Write letter · ${letterCost}`}
                    </button>
                  )
                }
              >
                {coverLetter?.status === "completed"
                  ? `Written ${coverLetter.created_at ? formatDate(coverLetter.created_at) : ""}`
                  : missing(coverLetterQuery) ? "Couldn't load. Retry above." : "Not written yet"}
              </MadeRow>
            </ul>
          </Panel>
        </div>

        <Panel className="lg:col-span-2" bodyClassName="gap-lg" title="Job Description">
          {/* Above with the resume's standing on each, once analyzed. */}
          {!sections?.length && (
            <>
              <ReadList
                title="Skills from JD"
                info="Every skill our parser found in this job description's text."
                names={jd?.parsed_skills}
                empty={jd ? "No parsed skills available." : "Loading…"}
              />
              <ReadList title="Keywords from JD" names={jd?.parsed_keywords} />
              <ReadList title="Certifications from JD" names={jd?.parsed_certifications} />
            </>
          )}
          <pre className={`max-h-[28rem] overflow-y-auto whitespace-pre-wrap font-sans text-body-sm leading-relaxed text-on-surface-variant [overflow-wrap:anywhere] [&_mark]:text-on-surface ${sections?.length ? "" : "border-t border-line pt-md"}`}>
            {jd ? <Marked runs={markPosting(jd.raw_text, matchedSkills, missingSkills)} /> : "Loading…"}
          </pre>
        </Panel>
      </div>

      <PrepQuestionsOffer here />
    </Page>
  );
}

/** What the posting was read as asking for, one kind of it. */
function ReadList({ title, info, names = [], empty }: { title: string; info?: string; names?: string[]; empty?: string }) {
  if (names.length === 0 && !empty) return null;
  return (
    <div className="flex flex-col gap-sm">
      <h3 className="flex items-center gap-xs text-label-md font-semibold text-on-surface">
        {title}
        {info && <InfoTooltip text={info} />}
      </h3>
      {names.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {names.map((name) => (
            <span key={name} className="rounded-md bg-surface-container px-sm py-0.5 text-label-sm font-medium text-on-surface">
              {name}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-body-sm text-on-surface-variant">{empty}</p>
      )}
    </div>
  );
}

const TILE = "grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-surface-container-lowest text-on-surface-variant shadow-sm";

/** One thing made for this job, with the button that opens or makes it.
 * `wide`: the button says more than a word, so it takes its own line. */
function MadeRow({ icon, title, action, error, wide = false, children }: {
  icon: React.ReactNode;
  title: string;
  action?: React.ReactNode;
  error?: string | null;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className={`flex items-center gap-3 px-md py-3 sm:px-lg ${wide ? "flex-wrap" : ""}`}>
      <span aria-hidden className={TILE}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-label-md text-on-surface">{title}</p>
        <p className="text-caption font-normal text-on-surface-variant">{children}</p>
        {error && <p role="alert" className="mt-xs text-caption text-error">{error}</p>}
      </div>
      {wide && action ? <div className="w-full pl-12">{action}</div> : action}
    </li>
  );
}
