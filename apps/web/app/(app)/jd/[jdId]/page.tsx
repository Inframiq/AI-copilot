"use client";
import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError, apiClient } from "@/lib/api-client";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { PageThumb } from "@/components/ui/PageThumb";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { TargetCompanyField } from "@/components/tailoring/TargetCompanyField";
import { useTailoringStore } from "@/stores/tailoring-store";
import { usePrepQuestionsStore, offerPrepQuestions } from "@/stores/prep-questions-store";
import { PrepQuestionsOffer } from "@/components/interview/PrepQuestionsOffer";
import type { CareerProfile } from "@/lib/career-profile-client";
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

  const [isGeneratingLetter, setIsGeneratingLetter] = useState(false);
  const [letterError, setLetterError] = useState<string | null>(null);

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
    if (!masterResume) return;
    setIsGeneratingLetter(true);
    setLetterError(null);
    try {
      const { cover_letter_id } = await apiClient.generateCoverLetter(masterResume.id, jdId, 50);
      // Invalidate so a return-navigation to this page within the default
      // 60s staleTime window (see providers.tsx) doesn't show the stale
      // "Not generated yet" state with a re-clickable Generate button.
      queryClient.invalidateQueries({ queryKey: ["jdCoverLetter", jdId] });
      queryClient.invalidateQueries({ queryKey: ["coverLetters"] });
      router.push(`/cover-letters/${cover_letter_id}`);
    } catch (e: unknown) {
      setLetterError(e instanceof Error ? e.message : "Failed to generate cover letter");
      setIsGeneratingLetter(false);
    }
  }

  // Only show the master resume; fall back to first resume if no profile set
  const masterResume = resumes.find((r) => r.id === careerProfile?.master_resume_id)
    ?? resumes[0]
    ?? null;

  // Read-only match analysis for this specific JD/resume pair — does not
  // touch the resume, same semantics as the JD Analyzer index page's
  // "Analyze Description" step.
  const {
    data: analysis, isLoading: isAnalyzing, isError: isAnalysisError, error: analysisError, refetch: refetchAnalysis,
  } = useQuery<AnalyzeOut>({
    queryKey: ["jdAnalysis", jdId, masterResume?.id],
    queryFn: async () => {
      const result = await apiClient.analyzeJd(masterResume!.id, jdId);
      // A fresh analysis costs a credit (a cached one is free) — keep the
      // meter honest either way.
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
      return result;
    },
    enabled: !!masterResume,
    // This calls a multi-LLM-call, rate-limited backend endpoint — not a
    // cheap read. Cache aggressively so revisiting this page doesn't
    // re-bill the analysis on every visit past the app's default 60s
    // staleTime.
    staleTime: 10 * 60 * 1000,
  });

  const matchedSkills = analysis?.matched_skills ?? [];
  const missingSkills = analysis?.missing_skills ?? [];

  function handleTailor() {
    if (!masterResume) {
      setTailorError("No resume found. Please create or set up a resume first.");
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
        atsScore: analysis.ats_score,
        matchedSkills: analysis.matched_skills,
        missingSkills: analysis.missing_skills,
        companyKeywords: analysis.company_keywords ?? [],
      });
    }
    // After setJd, which clears it for a different JD: the review page starts
    // the run on arrival, so this is when the company has to be in the store.
    useTailoringStore.getState().setCompanyName(company.trim());
    // Straight to the tailoring review, which runs the pipeline on arrival.
    // Not the Builder: its six sections are not part of this path.
    router.push(`/studio/${masterResume.id}/review`);
  }

  // Questions are made from the résumé saved to this JD, on request: the
  // Studio asks after Save to JD or Export, and "Generate questions" here
  // covers a "Not now", a JD saved before that was so, or a generation that
  // failed. Either way the same in-flight state shows here.
  const isGeneratingQuestions = usePrepQuestionsStore((s) => jdId in s.pending);
  // Only for the price shown — the server charges what it charges.
  const { data: subscription } = useQuery<Subscription>(subscriptionQuery);
  const questionsCost = subscription?.costs?.prep_questions ?? 5;
  const prepError = usePrepQuestionsStore((s) => s.errors[jdId] ?? null);
  // Asks first, with the price and balance — the same sheet as after a
  // save and in the Interview Center (it used to charge on the click).
  function handleGenerateQuestions() {
    offerPrepQuestions({ jdId, sessionId: null, title: jd?.title ?? "" });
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
    router.push(`/studio/${jdDetails?.resume_id ?? masterResume.id}`);
    setIsOpening(false);
  }

  const back = { label: "Back", onClick: () => router.back() };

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

  const keywords = [
    { label: "Matched", skills: matchedSkills, none: "None yet.", Icon: CheckCircle, icon: "text-success", chip: "bg-success-container text-on-success-container" },
    { label: "Not matched", skills: missingSkills, none: "None - full coverage.", Icon: WarningCircle, icon: "text-error", chip: "bg-error-container text-on-error-container" },
  ];

  return (
    <Page>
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
          title="Keywords"
          info="Which of this JD's skills your resume already covers, and which are missing. Tailor ranks the missing ones by how much each would raise your ATS score."
          aside={analysis && <span className="tabular">{analysis.ats_score}% ATS match</span>}
        >
          {!masterResume ? (
            <p className="text-body-sm text-on-surface-variant">No resume found. Create one first.</p>
          ) : isAnalyzing ? (
            <p role="status" className="text-body-sm text-on-surface-variant">Analyzing…</p>
          ) : isAnalysisError ? (
            <div className="flex flex-col items-start gap-sm">
              <p role="alert" className="text-body-sm text-error">
                {analysisError instanceof ApiError && analysisError.status === 402
                  ? analysisError.message
                  : "Failed to analyze this job description."}
              </p>
              <button type="button" onClick={() => refetchAnalysis()} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                Retry
              </button>
            </div>
          ) : matchedSkills.length === 0 && missingSkills.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">No keyword data available.</p>
          ) : (
            <div className="grid grid-cols-1 gap-md sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-line">
              {keywords.map(({ label, skills, none, Icon, icon, chip }) => (
                <div key={label} className="flex min-w-0 flex-col gap-sm sm:first:pr-lg sm:last:pl-lg">
                  <h3 className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                    <Icon size={16} weight="fill" className={icon} />
                    {label}
                    <span className="font-normal tabular text-on-surface-variant">{skills.length}</span>
                  </h3>
                  {skills.length > 0 ? (
                    <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                      {skills.map((skill) => (
                        <span key={skill} className={`rounded-md px-sm py-0.5 text-label-sm font-medium ${chip}`}>
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-body-sm text-on-surface-variant">{none}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>

        <div className="flex min-w-0 flex-col gap-section lg:row-span-2 lg:gap-3">
          <Panel title="Tailor for this job" bodyClassName="gap-md">
            {!masterResume ? (
              <p className="text-body-sm text-on-surface-variant">No resume found. Create one first.</p>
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
                  Tailor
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
                  No tailored resume yet - click Tailor above to generate one.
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
                      jdDetails.questions_total > 0 ? (
                        <button
                          onClick={() =>
                            router.push(`/interview/${jdDetails.questions_session_id ?? jdDetails.session_id}`)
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
                    {jdDetails.questions_total > 0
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
                  ) : (
                    <button
                      onClick={handleGenerateCoverLetter}
                      disabled={isGeneratingLetter || !masterResume || coverLetter?.status === "pending"}
                      className={`${BTN_SECONDARY} ${BTN_SM}`}
                    >
                      {isGeneratingLetter || coverLetter?.status === "pending" ? "Generating…" : "Generate"}
                    </button>
                  )
                }
              >
                {coverLetter?.status === "completed"
                  ? `Generated ${coverLetter.created_at ? formatDate(coverLetter.created_at) : ""}`
                  : coverLetter?.status === "pending"
                  ? "Generating…"
                  : coverLetter?.status === "failed"
                  ? "Generation failed - try again"
                  : "Not generated yet"}
              </MadeRow>
            </ul>
          </Panel>
        </div>

        <Panel className="lg:col-span-2" bodyClassName="gap-lg" title="Job Description">
          <div className="flex flex-col gap-sm">
            <h3 className="flex items-center gap-xs text-label-md font-semibold text-on-surface">
              Skills from JD
              <InfoTooltip text="Every skill our parser found in this job description's text." />
            </h3>
            {jd?.parsed_skills && jd.parsed_skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {jd.parsed_skills.map((skill) => (
                  <span key={skill} className="rounded-md bg-surface-container px-sm py-0.5 text-label-sm font-medium text-on-surface">
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-body-sm text-on-surface-variant">{jd ? "No parsed skills available." : "Loading…"}</p>
            )}
          </div>
          <pre className="max-h-[28rem] overflow-y-auto whitespace-pre-wrap border-t border-line pt-md font-sans text-body-sm leading-relaxed text-on-surface-variant [overflow-wrap:anywhere]">
            {jd?.raw_text ?? "Loading…"}
          </pre>
        </Panel>
      </div>

      <PrepQuestionsOffer />
    </Page>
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
