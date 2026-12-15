"use client";
import { PremiumCard } from "@/components/plans/PremiumCard";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useState, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useTourStore } from "@/stores/tour-store";
import {
  FileDashed,
  Brain,
  Heartbeat,
  Briefcase,
  BookOpen,
  Gauge,
  Trash,
} from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import type { CareerProfile } from "@/lib/career-profile-client";
import { careerProfileQuery, useHoldShell, useShellDataReady } from "@/lib/reveal";
import { computeProfileHealth } from "@/lib/profile-health";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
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
  not_started: "bg-surface-container text-on-surface-variant",
  learning: "bg-secondary-container text-on-secondary-container",
  done: "bg-success-accent/15 text-success-accent",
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
    icon: typeof Heartbeat;
    barWidth: string | null;
    action?: () => void;
  }> = [
    {
      label: "Profile Health",
      tooltip: "How complete My Profile is: contact details, headline, summary, jobs with dates and points, education and skills. Résumés don't change it; the Profile's Save does. A fuller profile means better tailored resumes.",
      value: hasProfile ? `${profileScore}%` : "-",
      badge: hasProfile ? profileLabel : "Complete profile",
      icon: Heartbeat,
      barWidth: hasProfile ? `${profileScore}%` : null,
      action: () => router.push("/profile"),
    },
    {
      label: "Active Applications",
      tooltip: "The number of job descriptions you've analyzed in JD Analyzer.",
      value: String(jds.length),
      badge: jdsThisWeek > 0 ? `+${jdsThisWeek} this week` : "Track your JDs",
      icon: Briefcase,
      barWidth: null,
      action: () => router.push("/jd"),
    },
    {
      label: "Interview Readiness",
      tooltip: "Based on the milestones in Interview Center: resume created, JD analyzed, a prep session started, and questions practiced.",
      value: `${interviewReadiness}%`,
      badge: interviewLabel,
      icon: Brain,
      barWidth: `${interviewReadiness}%`,
      action: () => router.push("/interview"),
    },
    // Every résumé made, deleted ones included (GET /resumes/made; the
    // user, 2026-12-08): the five-résumé limit makes people delete, and a
    // count of what's there now dropped with each one.
    {
      label: "Resumes Made",
      tooltip: "Every resume you've built in Resume Builder or tailored to a job, including ones you've since deleted. Uploads aren't counted, and resumes deleted before 8 Dec 2026 aren't on record.",
      value: made?.total ? String(made.total) : "-",
      badge: made?.total ? `${made.built} built · ${made.tailored} tailored` : "Build or tailor one",
      icon: FileDashed,
      barWidth: null,
      action: () => router.push(made?.total ? "/studio" : "/jd"),
    },
  ];

  return (
    <div className="max-w-[1440px] w-full mx-auto p-gutter pb-xxl flex flex-col gap-section">
      <ConnectionErrorBanner
        show={connectionError}
        onRetry={retryAll}
        isRetrying={isRetrying}
      />

      {/* Hero Greeting — the Get Started checklist that used to sit below
          it was removed: Quick Actions already offers the same three steps. */}
      <section className="pt-xs sm:pt-lg sm:pb-md min-h-[4rem] sm:min-h-[5.5rem]" aria-live="polite">
        {hello ? (
          <>
            <h1 className="text-headline-xl text-on-surface mb-sm font-bold" style={{ letterSpacing: "-0.02em" }}>
              {hello.title}
            </h1>
            <p className="text-body-md sm:text-body-lg text-on-surface-variant">{hello.subtitle}</p>
          </>
        ) : (
          // The real lines' type, so the placeholder is exactly as tall as
          // the greeting and nothing below moves when it arrives.
          <div aria-hidden>
            <p className="text-headline-xl mb-sm flex items-center">
              &#8203;<span className="skeleton h-[0.75em] w-72 max-w-full rounded-full" />
            </p>
            <p className="text-body-md sm:text-body-lg flex items-center">
              &#8203;<span className="skeleton h-[0.8em] w-96 max-w-full rounded-full" />
            </p>
          </div>
        )}
      </section>

      {/* Premium in one click: Free, or the last days of a paid period. */}
      <PremiumCard />

      {/* Key Metrics Bento Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
        {metrics.map(({ label, tooltip, value, badge, icon: Icon, barWidth, action }) => {
          // A clickable card is a div with role="button", never a <button>:
          // it holds the InfoTooltip's own <button>, and the HTML parser
          // won't nest buttons. The server-rendered page came apart at that
          // point, hydration failed, and a stray copy of the dashboard was
          // left above the real one.
          return (
            <div
              key={label}
              {...(action && {
                role: "button",
                tabIndex: 0,
                onClick: action,
                onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
                  // Keys pressed on the info icon inside are its own.
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    action();
                  }
                },
              })}
              className={`bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 hover:shadow-xl hover:shadow-on-surface/10 transition-shadow relative overflow-hidden flex flex-col justify-between gap-sm min-h-24 sm:h-32 w-full text-left${action ? " cursor-pointer active:scale-[0.98]" : ""}`}
            >
              <div className="flex justify-between items-start gap-xs">
                <span className="text-label-md text-on-surface-variant flex items-center gap-xs leading-tight">
                  {label}
                  <InfoTooltip text={tooltip} />
                </span>
                <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-full bg-primary/10 flex max-[359px]:hidden items-center justify-center">
                  <Icon size={18} weight="fill" className="text-primary" />
                </div>
              </div>
              {ready ? (
                <div className="flex flex-wrap items-baseline gap-x-sm">
                  <span className="text-headline-xl text-on-surface">{value}</span>
                  {badge && (
                    <span className="text-label-sm text-success-accent">{badge}</span>
                  )}
                </div>
              ) : (
                <div aria-hidden className="flex items-center gap-x-sm text-headline-xl">
                  &#8203;<span className="skeleton h-[0.7em] w-12 rounded-full" />
                  <span className="skeleton h-3 w-14 rounded-full" />
                </div>
              )}
              {ready && barWidth && (
                <div className="absolute bottom-0 left-0 w-full h-1 bg-surface-variant">
                  <div className="h-full bg-primary rounded-r-full transition-all duration-700" style={{ width: barWidth }} />
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Quick Actions + Recent Resumes */}
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-cols-2 gap-gutter">
        {/* Quick Actions */}
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 flex flex-col gap-md">
          <h2 className="text-headline-md text-on-surface font-semibold flex items-center gap-xs sm:gap-sm">
            <span><span className="hidden sm:inline">Quick </span>Actions</span>
            <InfoTooltip text="The fastest way into the app's main tools - analyzing a JD, checking an ATS score, building a resume, or practicing interview questions." />
          </h2>
          {createError && (
            <p className="text-body-sm text-error">{createError}</p>
          )}
          <div className="flex flex-col gap-sm">
            <button
              onClick={() => router.push("/jd")}
              className="flex items-center gap-sm sm:gap-md p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:bg-surface-container hover:shadow-md active:bg-surface-container transition-all text-left"
            >
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-surface-container rounded-lg text-primary flex max-[359px]:hidden items-center justify-center shrink-0">
                <FileDashed size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-on-surface leading-tight">
                  <span className="sm:hidden">Analyze a JD</span>
                  <span className="hidden sm:inline">Analyze a Job Description</span>
                </p>
                <p className="hidden sm:block text-caption text-on-surface-variant">Get your match score instantly</p>
              </div>
            </button>
            <button
              onClick={() => router.push("/ats-check")}
              className="flex items-center gap-sm sm:gap-md p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:bg-surface-container hover:shadow-md active:bg-surface-container transition-all text-left"
            >
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-surface-container rounded-lg text-primary flex max-[359px]:hidden items-center justify-center shrink-0">
                <Gauge size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-on-surface leading-tight">
                  <span className="sm:hidden">ATS score</span>
                  <span className="hidden sm:inline">Check Your ATS Score</span>
                </p>
                <p className="hidden sm:block text-caption text-on-surface-variant">See how an ATS reads a resume</p>
              </div>
            </button>
            <button
              onClick={createNewResume}
              className="flex items-center gap-sm sm:gap-md p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:bg-surface-container hover:shadow-md active:bg-surface-container transition-all text-left"
            >
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-surface-container rounded-lg text-primary flex max-[359px]:hidden items-center justify-center shrink-0">
                <Brain size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-on-surface leading-tight">
                  <span className="sm:hidden">New résumé</span>
                  <span className="hidden sm:inline">Create New Resume</span>
                </p>
                <p className="hidden sm:block text-caption text-on-surface-variant">Build with AI assistance</p>
              </div>
            </button>
            <button
              onClick={() => router.push("/interview")}
              className="flex items-center gap-sm sm:gap-md p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:bg-surface-container hover:shadow-md active:bg-surface-container transition-all text-left"
            >
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-surface-container rounded-lg text-primary flex max-[359px]:hidden items-center justify-center shrink-0">
                <Briefcase size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-on-surface leading-tight">
                  <span className="sm:hidden">Practice</span>
                  <span className="hidden sm:inline">Practice Interviews</span>
                </p>
                <p className="hidden sm:block text-caption text-on-surface-variant">AI-powered mock sessions</p>
              </div>
            </button>
          </div>
        </div>

        {/* Recent Resumes */}
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 flex flex-col gap-md">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-md text-on-surface font-semibold flex items-center gap-xs sm:gap-sm">
              <span>Recent<span className="hidden sm:inline"> Resumes</span></span>
              <InfoTooltip text="Your most recently updated resumes - click one to open it in Resume Builder. The percentage is its ATS score, if it's been tailored to a JD." />
            </h2>
            <button
              onClick={createNewResume}
              className="shrink-0 whitespace-nowrap py-sm -my-sm px-xs -mx-xs text-label-sm text-primary hover:text-primary-container transition-colors"
            >
              + New
            </button>
          </div>
          {!ready ? (
            <div aria-hidden className="flex flex-col gap-sm">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-sm sm:gap-md p-sm sm:p-md rounded-xl border border-outline-variant/20">
                  <div className="skeleton w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-lg" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="skeleton h-4 w-3/5 rounded-full" />
                    <div className="skeleton h-3 w-1/4 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : resumes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-xl text-center gap-md">
              <div className="w-12 h-12 rounded-full bg-surface-container-high flex items-center justify-center">
                <FileDashed size={24} className="text-on-surface-variant" />
              </div>
              <div>
                <p className="text-body-md text-on-surface font-medium mb-xs">No resumes yet</p>
                <p className="text-body-sm text-on-surface-variant">Create your first tailored resume</p>
              </div>
              <button
                onClick={createNewResume}
                className="px-lg py-md rounded-xl text-label-md text-on-primary bg-primary shadow-lg shadow-primary/20 hover:shadow-xl hover:scale-[0.98] active:scale-95 transition-all duration-200"
              >
                Create Resume
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-sm overflow-y-auto">
              {resumes.slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-sm p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:bg-surface-container hover:shadow-sm active:bg-surface-container cursor-pointer transition-all"
                  onClick={() => router.push(`/studio/${r.id}`)}
                >
                  <div className="flex min-w-0 items-center gap-sm sm:gap-md">
                    <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-lg bg-surface-container flex max-[359px]:hidden items-center justify-center">
                      <FileDashed size={16} className="text-primary" />
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-label-md text-on-surface truncate">{r.title}</span>
                      <span className="truncate text-caption text-on-surface-variant">
                        {formatDate(r.updated_at)}
                      </span>
                    </div>
                  </div>
                  {r.ats_score != null && (
                    <span className="text-label-sm text-primary font-semibold shrink-0">{r.ats_score}%</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Learning Path */}
      {ready && learningItems.length > 0 && (
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 flex flex-col gap-md">
          <div className="flex items-center gap-sm">
            <BookOpen size={20} className="text-primary" />
            <h2 className="text-headline-md text-on-surface font-semibold">Learning Path</h2>
            <InfoTooltip text="Skills a job description flagged as missing from your profile. Click a skill's status pill to cycle it: Not started → Learning → Done." />
            <span className="text-caption text-on-surface-variant">
              {learningItems.filter((li) => li.status === "done").length}/{learningItems.length} done
            </span>
          </div>
          <p className="hidden sm:block text-body-sm text-on-surface-variant -mt-sm">
            Skills flagged from JD Analyzer. Click a status to cycle it.
          </p>
          <div className="flex flex-col gap-sm">
            {learningItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-md p-md rounded-xl border border-outline-variant/20"
              >
                <div className="flex flex-col min-w-0">
                  <span className="text-label-md text-on-surface truncate">{item.skill}</span>
                  {item.source_jd_title && (
                    <span className="text-caption text-on-surface-variant truncate">
                      From: {item.source_jd_title}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-sm shrink-0">
                  <button
                    onClick={() => handleCycleStatus(item)}
                    className={`px-sm py-xs pill pill-interactive rounded-full text-caption font-semibold hover:opacity-80 transition-opacity ${STATUS_COLOR[item.status]}`}
                  >
                    {STATUS_LABEL[item.status]}
                  </button>
                  <button
                    onClick={() => handleRemoveLearningItem(item.id)}
                    aria-label="Remove from learning path"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error-container/50 hover:text-error transition-colors"
                  >
                    <Trash size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
