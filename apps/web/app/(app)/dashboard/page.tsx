"use client";
import { PremiumCard } from "@/components/plans/PremiumCard";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useState, useEffect, useMemo } from "react";
import { ScoreMeter } from "@/components/ui/ScoreMeter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useTourStore } from "@/stores/tour-store";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle,
  Circle,
  CircleHalf,
  FileDashed,
  FileText,
  Gauge,
  MicrophoneStage,
  Plus,
  Trash,
} from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import type { CareerProfile } from "@/lib/career-profile-client";
import { careerProfileQuery, useHoldShell, useShellDataReady } from "@/lib/reveal";
import { computeProfileHealth } from "@/lib/profile-health";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { EmptyState, Page, PageHeader, Panel } from "@/components/ui/Page";
import { BTN_ICON, BTN_PRIMARY, BTN_QUIET, BTN_SM, PANEL, ROW } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { useTailoringStore } from "@/stores/tailoring-store";
import { createBrowserClient } from "@/lib/supabase";
import { firstName, greeting, isNewAccount, type Greeting } from "@/lib/greeting";
import type { Resume, JobDescription, LearningItem, PrepQuestionWithJdOut } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";

const STATUS_CYCLE: Record<LearningItem["status"], LearningItem["status"]> = {
  not_started: "learning",
  learning: "done",
  done: "not_started",
};

const STATUS_LABEL: Record<LearningItem["status"], string> = {
  not_started: "Not started",
  learning: "Learning",
  done: "Done",
};

const STATUS_COLOR: Record<LearningItem["status"], string> = {
  not_started: "border-outline-variant text-on-surface-variant",
  learning: "border-primary/40 bg-primary-fixed text-on-primary-fixed-variant",
  done: "border-success/30 bg-success-container text-on-success-container",
};

const STATUS_ICON: Record<LearningItem["status"], typeof Circle> = {
  not_started: Circle,
  learning: CircleHalf,
  done: CheckCircle,
};

export default function DashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startTour = useTourStore((s) => s.start);
  const queryClient = useQueryClient();
  const sessionId = useTailoringStore((s) => s.sessionId);
  const [createError, setCreateError] = useState<string | null>(null);

  // "?tour=1" is set by onboarding's finish() and by the Account page's
  // "Replay guide" link — both routes into the same trigger, so there's no
  // separate "auto vs. replay" branch to keep in sync.
  useEffect(() => {
    if (searchParams.get("tour") === "1") {
      startTour();
      router.replace("/dashboard");
    }
  }, [searchParams, startTour, router]);

  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
    staleTime: 2 * 60 * 1000,
  });
  const resumes = resumesQuery.data ?? [];

  // Under ["resumes"], so every save or delete that refreshes the list
  // refreshes this count too.
  const madeQuery = useQuery({
    queryKey: ["resumes", "made"],
    queryFn: () => apiClient.getResumesMade(),
    staleTime: 2 * 60 * 1000,
  });
  const made = madeQuery.data;
  const jdsQuery = useQuery<JobDescription[]>({
    queryKey: ["jds"],
    queryFn: () => apiClient.getJds(),
    staleTime: 2 * 60 * 1000,
  });
  const jds = jdsQuery.data ?? [];

  const learningQuery = useQuery<LearningItem[]>({
    queryKey: ["learning"],
    queryFn: () => apiClient.getLearningItems(),
    staleTime: 2 * 60 * 1000,
  });
  const learningItems = learningQuery.data ?? [];

  // My Profile (career_profiles) — the source of truth behind the Profile
  // Health KPI. Shared ["careerProfile"] key, so this is usually warm from
  // the Profile page / studio editor.
  const profileQuery = useQuery<CareerProfile | null>(careerProfileQuery);
  const careerProfile = profileQuery.data ?? null;

  // Any core query failing means the dashboard's numbers below are partial —
  // surface that instead of rendering confident zeros over a backend outage.
  const connectionError =
    resumesQuery.isError || jdsQuery.isError || learningQuery.isError || profileQuery.isError;
  const isRetrying =
    resumesQuery.isFetching || jdsQuery.isFetching || learningQuery.isFetching || profileQuery.isFetching;
  const retryAll = () => {
    resumesQuery.refetch();
    jdsQuery.refetch();
    learningQuery.refetch();
    profileQuery.refetch();
  };

  // All interview questions the user has generated (across every JD), not
  // just the current session's — this is what "interview prep has begun"
  // actually means. Uploading a resume in My Profile generates none of these.
  const questionsQuery = useQuery<PrepQuestionWithJdOut[]>({
    queryKey: ["myQuestions"],
    queryFn: () => apiClient.getMyQuestions(),
    staleTime: 2 * 60 * 1000,
  });
  const myQuestions = questionsQuery.data ?? [];

  async function handleCycleStatus(item: LearningItem) {
    const nextStatus = STATUS_CYCLE[item.status];
    queryClient.setQueryData<LearningItem[]>(["learning"], (list) =>
      list?.map((li) => (li.id === item.id ? { ...li, status: nextStatus } : li))
    );
    try {
      await apiClient.updateLearningItemStatus(item.id, nextStatus);
    } catch (err) {
      console.error("Failed to update learning item:", err);
      queryClient.setQueryData<LearningItem[]>(["learning"], (list) =>
        list?.map((li) => (li.id === item.id ? { ...li, status: item.status } : li))
      );
    }
  }

  async function handleRemoveLearningItem(id: string) {
    const previous = learningItems;
    queryClient.setQueryData<LearningItem[]>(["learning"], (list) =>
      list?.filter((li) => li.id !== id)
    );
    try {
      await apiClient.deleteLearningItem(id);
    } catch (err) {
      console.error("Failed to remove learning item:", err);
      queryClient.setQueryData<LearningItem[]>(["learning"], previous);
    }
  }

  async function createNewResume() {
    setCreateError(null);
    try {
      const resume = await apiClient.createResume({
        title: "Untitled Resume",
        content: {
          contact: { name: "", email: "" },
          experience: [],
          education: [],
          skills: [],
        },
      });
      router.push(`/studio/${resume.id}`);
    } catch (err) {
      if (isResumeLimitCancelled(err)) return;
      setCreateError(err instanceof Error ? err.message : "Failed to create resume. Check your connection.");
    }
  }

  // Who is signed in, for the greeting: whether this is their first session,
  // and the name they signed up with (Google gives full_name) for when My
  // Profile has none yet.
  const authUserQuery = useQuery({
    queryKey: ["authUser"],
    queryFn: async () => (await createBrowserClient().auth.getUser()).data.user,
    staleTime: 5 * 60 * 1000,
  });
  const authUser = authUserQuery.data ?? null;
  const greetingName = firstName(
    careerProfile?.contact?.name ||
      (authUser?.user_metadata?.full_name as string | undefined) ||
      (authUser?.user_metadata?.name as string | undefined),
  );
  const isNew = isNewAccount(authUser?.created_at, authUser?.last_sign_in_at);

  // The whole page — greeting, numbers, résumés, learning path — and the
  // shell's credit balance and avatar appear in one frame, once every query
  // behind them has settled (lib/reveal). Each used to draw itself when its
  // own request returned: "No resumes yet" and zeros first, the real values
  // over the next two seconds.
  const shellReady = useShellDataReady();
  const ready =
    shellReady &&
    [resumesQuery, madeQuery, jdsQuery, learningQuery, profileQuery, questionsQuery, authUserQuery].every((q) => !q.isPending);
  useHoldShell(!ready);

  // Picked once per visit. Never part of the server render: no query has
  // data there, so `ready` is false until the browser has loaded them.
  const [pick] = useState(Math.random);
  const hello = useMemo<Greeting | null>(
    () => (ready ? greeting({ name: greetingName, isNew, hour: new Date().getHours(), pick }) : null),
    [ready, greetingName, isNew, pick],
  );

  const hasProfile = !!careerProfile?.contact?.name?.trim();
  const { score: profileScore, label: profileLabel } = computeProfileHealth(careerProfile);

  const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const jdsThisWeek = jds.filter((jd) => new Date(jd.created_at).getTime() >= oneWeekAgo).length;


  // Same formula as Interview Center's Overall Readiness gauge — each
  // milestone is worth 20 pts, practiced-question ratio fills the last 40.
  // Deliberately does NOT count "has a resume": interview readiness begins
  // with a JD analyzed, questions generated (JD tailoring or the Interview
  // tab), and a practice session — never from a My Profile resume upload.
  const answeredCount = myQuestions.filter((q) => q.practiced_at).length;
  const practiceScore = myQuestions.length > 0 ? (answeredCount / myQuestions.length) * 40 : 0;
  const interviewReadiness = Math.round(
    (jds.length > 0 ? 20 : 0) +
    (myQuestions.length > 0 ? 20 : 0) +
    (sessionId ? 20 : 0) +
    practiceScore
  );
  const interviewLabel =
    interviewReadiness >= 80 ? "Ready" : interviewReadiness > 0 ? "In progress" : "Needs prep";

  const metrics: Array<{
    label: string;
    tooltip: string;
    value: string;
    badge: string;
    /** 0-100 where the figure is a share of something, null where it's a count. */
    share: number | null;
    action: () => void;
  }> = [
    {
      label: "Profile Health",
      tooltip: "How complete My Profile is: contact details, headline, summary, jobs with dates and points, education and skills. Résumés don't change it; the Profile's Save does. A fuller profile means better tailored resumes.",
      value: hasProfile ? `${profileScore}%` : "-",
      badge: hasProfile ? profileLabel : "Complete profile",
      share: hasProfile ? profileScore : null,
      action: () => router.push("/profile"),
    },
    {
      label: "Interview Readiness",
      tooltip: "Based on the milestones in Interview Center: a JD analyzed, questions generated, a prep session started, and questions practiced.",
      value: `${interviewReadiness}%`,
      badge: interviewLabel,
      share: interviewReadiness,
      action: () => router.push("/interview"),
    },
    {
      label: "Active Applications",
      tooltip: "The number of job descriptions you've analyzed in JD Analyzer.",
      value: String(jds.length),
      badge: jdsThisWeek > 0 ? `+${jdsThisWeek} this week` : "Track your JDs",
      share: null,
      action: () => router.push("/jd"),
    },
    // Every résumé made, deleted ones included (GET /resumes/made; the
    // user, 2026-12-08): the five-résumé limit makes people delete, and a
    // count of what's there now dropped with each one.
    {
      label: "Resumes Made",
      tooltip: "Every resume you've built in Resume Builder or tailored to a job, including ones you've since deleted. Uploads aren't counted, and resumes deleted before 8 Dec 2026 aren't on record.",
      value: made?.total ? String(made.total) : "-",
      badge: made?.total ? `${made.built} built · ${made.tailored} tailored` : "Build or tailor one",
      share: null,
      action: () => router.push(made?.total ? "/studio" : "/jd"),
    },
  ];

  // The four ways in. Analyzing a job is where every other one leads or
  // starts, so it alone is filled. Icons match the sidebar's.
  const actions = [
    { title: "Analyze a job description", short: "Analyze a job", detail: "See how well your resume matches it", icon: FileDashed, go: () => router.push("/jd") },
    { title: "Check your ATS score", short: "Check ATS score", detail: "See how an ATS reads a resume", icon: Gauge, go: () => router.push("/ats-check") },
    { title: "Create a new resume", short: "Create a resume", detail: "Build it one section at a time", icon: FileText, go: createNewResume },
    { title: "Practice for an interview", short: "Practice interviews", detail: "Questions made from your own jobs", icon: MicrophoneStage, go: () => router.push("/interview") },
  ];

  /** Which job a résumé was tailored for, where one is saved to it. */
  const jobFor = (resumeId: string) => jds.find((jd) => jd.tailored_resume_id === resumeId);

  return (
    <Page>
      <ConnectionErrorBanner
        show={connectionError}
        onRetry={retryAll}
        isRetrying={isRetrying}
      />

      {hello ? (
        <PageHeader live title={hello.title} description={hello.subtitle} />
      ) : (
        // The real lines' type, so the placeholder is exactly as tall as
        // the greeting and nothing below moves when it arrives.
        <div aria-hidden>
          <p className="font-display text-headline-xl flex items-center">
            &#8203;<span className="skeleton h-[0.75em] w-72 max-w-full rounded-full" />
          </p>
          <p className="mt-1 text-body-sm sm:text-body-md flex items-center">
            &#8203;<span className="skeleton h-[0.8em] w-96 max-w-full rounded-full" />
          </p>
        </div>
      )}

      {/* What to do, before how things stand. */}
      <section aria-label="Quick actions" className="flex flex-col gap-sm">
        <div className="grid grid-cols-2 gap-sm sm:gap-3 lg:grid-cols-4">
          {actions.map(({ title, short, detail, icon: Icon, go }, i) => {
            const lead = i === 0;
            return (
              <button
                key={title}
                type="button"
                onClick={go}
                className={`group flex min-w-0 flex-col items-start gap-3 rounded-2xl border p-md text-left transition-colors duration-150 sm:gap-lg ${FOCUS_RING} ${
                  lead
                    ? "border-primary bg-primary text-on-primary hover:border-primary-container hover:bg-primary-container"
                    : "border-line bg-surface-container-lowest text-on-surface hover:border-outline-variant hover:bg-surface-container-low"
                }`}
              >
                <span className="flex w-full items-center justify-between">
                  <Icon size={22} className={lead ? "" : "text-primary"} />
                  <ArrowRight
                    size={16}
                    className={`transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none ${lead ? "opacity-80" : "text-outline"}`}
                  />
                </span>
                <span className="min-w-0">
                  <span className="block text-label-md font-semibold">
                    <span className="sm:hidden">{short}</span>
                    <span className="hidden sm:inline">{title}</span>
                  </span>
                  <span className={`mt-0.5 hidden text-label-sm font-normal sm:block ${lead ? "text-on-primary/85" : "text-on-surface-variant"}`}>{detail}</span>
                </span>
              </button>
            );
          })}
        </div>
        {createError && <p role="alert" className="text-body-sm text-error">{createError}</p>}
      </section>

      <div className="grid grid-cols-1 gap-section lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-3 3xl:grid-cols-[minmax(0,1fr)_400px]">
        <Panel
          title="Recent resumes"
          info="Your most recently updated resumes - click one to open it in Resume Builder. The percentage is its ATS score, if it's been tailored to a JD."
          flush
          aside={
            <>
              <button type="button" onClick={createNewResume} className={`${BTN_QUIET} ${BTN_SM}`}>
                <Plus size={14} weight="bold" /> <span className="max-2xs:sr-only">New</span>
              </button>
              {ready && resumes.length > 0 && (
                <Link href="/studio" className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
                  View all
                </Link>
              )}
            </>
          }
        >
          {!ready ? (
            <div aria-hidden className="divide-y divide-line">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex h-[64px] items-center gap-3 px-md sm:px-lg">
                  <div className="skeleton h-9 w-9 shrink-0 rounded-lg" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="skeleton h-3.5 w-3/5 rounded-full" />
                    <div className="skeleton h-3 w-1/4 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : resumes.length === 0 ? (
            <EmptyState
              icon={<FileText size={20} />}
              title="No resumes yet"
              action={
                <button type="button" onClick={createNewResume} className={`${BTN_PRIMARY} ${BTN_SM}`}>
                  Create resume
                </button>
              }
            >
              Create your first tailored resume
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {resumes.slice(0, 5).map((r) => {
                const job = jobFor(r.id);
                const about = r.is_master ? "Master résumé" : job ? `Tailored to ${job.title}` : null;
                return (
                  <li key={r.id}>
                    <Link
                      href={`/studio/${r.id}`}
                      className={`flex min-h-[64px] items-center gap-3 px-md py-sm sm:px-lg ${ROW}`}
                    >
                      <span aria-hidden className="hidden h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-container text-on-surface-variant sm:grid">
                        <FileText size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label-md text-on-surface">{r.title}</span>
                        <span className="block truncate text-caption font-normal text-on-surface-variant">
                          {about && `${about} · `}
                          {formatDate(r.updated_at)}
                        </span>
                      </span>
                      {r.ats_score != null && <ScoreMeter score={r.ats_score} />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {/* How things stand: a column beside the résumés, two by two on
            narrower screens. The hairlines are the panel showing through. */}
        <section aria-label="Your progress" className={`${PANEL} grid grid-cols-2 gap-px overflow-hidden bg-line! md:grid-cols-4 lg:grid-cols-1`}>
          {metrics.map(({ label, tooltip, value, badge, share, action }) => {
            // A clickable card is a div with role="button", never a <button>:
            // it holds the InfoTooltip's own <button>, and the HTML parser
            // won't nest buttons. The server-rendered page came apart at that
            // point, hydration failed, and a stray copy of the dashboard was
            // left above the real one.
            return (
              <div
                key={label}
                role="button"
                tabIndex={0}
                onClick={action}
                onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
                  // Keys pressed on the info icon inside are its own.
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    action();
                  }
                }}
                className="flex min-h-[84px] min-w-0 cursor-pointer flex-col justify-center gap-sm bg-surface-container-lowest px-md py-3 text-left transition-colors hover:bg-surface-container-low focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-lg"
              >
                <div className="flex flex-col gap-0.5 lg:flex-row lg:items-center lg:justify-between lg:gap-sm">
                  <div className="min-w-0">
                    <span className="flex items-center gap-xs text-label-sm text-on-surface-variant lg:text-label-md lg:text-on-surface">
                      {label}
                      <InfoTooltip text={tooltip} />
                    </span>
                    {ready && <span className="hidden text-caption font-normal text-on-surface-variant lg:block">{badge}</span>}
                  </div>
                  {ready ? (
                    <span className="font-display text-headline-lg tabular text-on-surface">{value}</span>
                  ) : (
                    <span aria-hidden className="flex items-center text-headline-lg">
                      &#8203;<span className="skeleton h-[0.7em] w-12 rounded-full" />
                    </span>
                  )}
                  {ready && <span className="truncate text-caption font-normal text-on-surface-variant lg:hidden">{badge}</span>}
                </div>
                {ready && share !== null && (
                  <div aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-surface-container-high">
                    <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${share}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>

      {/* Premium in one click: Free, or the last days of a paid period. */}
      <PremiumCard />

      {ready && learningItems.length > 0 && (
        <Panel
          title="Learning path"
          info="Skills a job description flagged as missing from your profile. Click a skill's status to move it on: Not started → Learning → Done."
          flush
          aside={
            <span className="tabular">
              {learningItems.filter((li) => li.status === "done").length} of {learningItems.length} done
            </span>
          }
        >
          <ul className="divide-y divide-line">
            {learningItems.map((item) => {
              const StatusIcon = STATUS_ICON[item.status];
              return (
                <li key={item.id} className="flex min-h-[56px] items-center justify-between gap-md px-md py-sm sm:px-lg">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-label-md text-on-surface">{item.skill}</span>
                    {item.source_jd_title && (
                      <span className="truncate text-caption font-normal text-on-surface-variant">
                        From: {item.source_jd_title}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-xs">
                    <button
                      type="button"
                      onClick={() => handleCycleStatus(item)}
                      title="Change status"
                      className={`inline-flex h-8 min-w-[7.25rem] items-center justify-center gap-1.5 rounded-full border px-3 text-caption font-medium transition-colors hover:border-outline ${FOCUS_RING} ${STATUS_COLOR[item.status]}`}
                    >
                      <StatusIcon size={14} weight={item.status === "not_started" ? "regular" : "fill"} aria-hidden />
                      {STATUS_LABEL[item.status]}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveLearningItem(item.id)}
                      aria-label="Remove from learning path"
                      className={`${BTN_ICON} -mr-xs hover:bg-error-container hover:text-error`}
                    >
                      <Trash size={16} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </Page>
  );
}
