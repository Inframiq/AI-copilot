"use client";
import { PremiumCard } from "@/components/plans/PremiumCard";
import { useState, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTourStore } from "@/stores/tour-store";
import { apiClient } from "@/lib/api-client";
import type { CareerProfile } from "@/lib/career-profile-client";
import { careerProfileQuery, useHoldShell, useShellDataReady } from "@/lib/reveal";
import { computeProfileHealth } from "@/lib/profile-health";
import { isActive, nextStep } from "@/lib/next-step";
import { FOCUS_RING } from "@/lib/focus";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Page, PageHeader } from "@/components/ui/Page";
import { LearningPath } from "@/components/dashboard/LearningPath";
import { QuickActions } from "@/components/dashboard/QuickActions";
import { ProgressList } from "@/components/dashboard/ProgressList";
import { RecentResumes } from "@/components/dashboard/RecentResumes";
import { StageBar } from "@/components/dashboard/StageBar";
import { Completion, Count, Made, Readiness, StatusCard } from "@/components/dashboard/StatusCard";
import { WorthReading } from "@/components/dashboard/WorthReading";
import { useTailoringStore } from "@/stores/tailoring-store";
import { createBrowserClient } from "@/lib/supabase";
import { firstName, greeting, isNewAccount, type Greeting } from "@/lib/greeting";
import { usePrepAccess } from "@/lib/prep-access";
import type { Resume, JobDescription, LearningItem, PrepQuestionWithJdOut } from "@career-copilot/types";

const STATUS_CYCLE: Record<LearningItem["status"], LearningItem["status"]> = {
  not_started: "learning",
  learning: "done",
  done: "not_started",
};

export default function DashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startTour = useTourStore((s) => s.start);
  const queryClient = useQueryClient();
  const sessionId = useTailoringStore((s) => s.sessionId);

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

  // Known as soon as the profile is, so a complete one never shows a card
  // that then goes away.
  const showHealth = profileQuery.isPending || !hasProfile || profileScore < 100;

  // A first session with nothing in it keeps its welcome line.
  const step = isNew && jds.length === 0 ? null : nextStep(jds, myQuestions);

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
  const { locked: prepLocked } = usePrepAccess();
  const interviewDetail = prepLocked
    ? "Part of Premium"
    : myQuestions.length > 0
      ? `${answeredCount} of ${myQuestions.length} ${myQuestions.length === 1 ? "question" : "questions"} practiced`
      : jds.length > 0
        ? "Make questions for a saved job"
        : "Analyze a job to begin";

  return (
    <Page>
      <ConnectionErrorBanner
        show={connectionError}
        onRetry={retryAll}
        isRetrying={isRetrying}
      />

      {/* A wide column to work in and a narrow one for how things stand.
          Below lg both dissolve into one, in the order they are needed. */}
      <div className="flex flex-col gap-section lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-xl xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-x-[48px] 3xl:grid-cols-[minmax(0,1fr)_380px] 3xl:gap-x-[64px]">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-xl">
          {hello ? (
            <PageHeader
              live
              title={hello.title}
              description={
                // Two lines kept on a phone, where a step usually needs them,
                // so nothing below moves when it arrives.
                <span className="block max-sm:min-h-[2lh]">
                  {step ? (
                    <>
                      Next up:{" "}
                      <Link
                        href={step.href}
                        className={`rounded-sm font-medium text-primary underline-offset-4 hover:underline ${FOCUS_RING}`}
                      >
                        {step.text}
                      </Link>
                    </>
                  ) : (
                    hello.subtitle
                  )}
                </span>
              }
            />
          ) : (
            // The real lines' type, so the placeholder is exactly as tall as
            // the greeting and nothing below moves when it arrives.
            <div aria-hidden>
              <p className="font-display text-headline-xl flex items-center">
                &#8203;<span className="skeleton h-[0.75em] w-72 max-w-full rounded-full" />
              </p>
              <p className="mt-1 flex items-center text-body-sm max-sm:min-h-[2lh] sm:text-body-md">
                &#8203;<span className="skeleton h-[0.8em] w-96 max-w-full rounded-full" />
              </p>
            </div>
          )}

          <QuickActions />
          {/* Phones: the four progress cards as one list (from 640px, the cards). */}
          <ProgressList
            ready={ready}
            items={[
              ...(showHealth
                ? [{
                    label: "Profile health",
                    value: hasProfile ? `${profileScore}%` : "-",
                    detail: hasProfile ? profileLabel : "Complete profile",
                    href: "/profile",
                    share: hasProfile ? profileScore : 0,
                  }]
                : []),
              { label: "Interview readiness", value: `${interviewReadiness}%`, detail: interviewDetail, href: "/interview", share: interviewReadiness },
              {
                label: "Active applications",
                value: String(jds.filter(isActive).length),
                detail: jds.length > 0 ? `of ${jds.length} saved ${jds.length === 1 ? "job" : "jobs"}` : "Track your JDs",
                href: "/jd",
              },
              {
                label: "Resumes made",
                value: String(made?.total ?? 0),
                detail: made?.total ? `${made.built} built · ${made.tailored} tailored` : "Build or tailor one",
                href: made?.total ? "/studio" : "/jd",
              },
            ]}
          />
          <RecentResumes resumes={resumes} jds={jds} ready={ready} />
          {ready && learningItems.length > 0 && (
            <div className="min-w-0 max-lg:order-1">
              <LearningPath items={learningItems} onCycle={handleCycleStatus} onRemove={handleRemoveLearningItem} />
            </div>
          )}
        </div>

        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
          <section aria-label="Your progress" className="grid grid-cols-2 gap-3 max-sm:hidden lg:grid-cols-1">

            {/* Gone once the profile is complete, back when it isn't (the
                user, 2026-12-16): at 100% it had nothing left to say. */}
            {showHealth && (
              <StatusCard
                label="Profile Health"
                tooltip="How complete My Profile is: contact details, headline, summary, jobs with dates and points, education and skills. Résumés don't change it; the Profile's Save does. A fuller profile means better tailored resumes."
                opens="My Profile"
                ready={ready}
                onOpen={() => router.push("/profile")}
              >
                <Completion value={hasProfile ? profileScore : null} detail={hasProfile ? profileLabel : "Complete profile"} />
              </StatusCard>
            )}
            <StatusCard
              label="Interview Readiness"
              tooltip="Based on the milestones in Interview Center: a JD analyzed, questions generated, a prep session started, and questions practiced."
              opens="Interview Center"
              wide={!showHealth}
              ready={ready}
              onOpen={() => router.push("/interview")}
            >
              <Readiness value={interviewReadiness} detail={interviewDetail} />
            </StatusCard>
            <StatusCard
              label="Active Applications"
              tooltip="Jobs applied for and not yet decided: Applied, Interview, Final Round and Offer. Set a job's status in JD Analyzer."
              opens="JD Analyzer"
              wide
              ready={ready}
              onOpen={() => router.push("/jd")}
            >
              <Count
                value={jds.filter(isActive).length}
                detail={jds.length > 0 ? `of ${jds.length} saved ${jds.length === 1 ? "job" : "jobs"}` : "Track your JDs"}
              >
                <StageBar jds={jds} />
              </Count>
            </StatusCard>
            {/* Every résumé made, deleted ones included (GET /resumes/made; the
                user, 2026-12-08): the five-résumé limit makes people delete, and
                a count of what's there now dropped with each one. */}
            <StatusCard
              label="Resumes Made"
              tooltip="Every resume you've built in Resume Builder or tailored to a job, including ones you've since deleted. Uploads aren't counted, and resumes deleted before 8 Dec 2026 aren't on record."
              opens={made?.total ? "Resume Builder" : "JD Analyzer"}
              wide
              ready={ready}
              onOpen={() => router.push(made?.total ? "/studio" : "/jd")}
            >
              <Made
                total={made?.total ?? 0}
                detail={made?.total ? `${made.built} built · ${made.tailored} tailored` : "Build or tailor one"}
              />
            </StatusCard>
          </section>

          {/* Premium in one click: Free, or the last days of a paid period. */}
          <PremiumCard />

          <div className="min-w-0 max-lg:order-1">
            <WorthReading />
          </div>
        </div>
      </div>
    </Page>
  );
}
