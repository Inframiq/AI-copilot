"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api-client";
import { QuestionCard } from "@/components/interview/QuestionCard";
import { Segments } from "@/components/interview/Interviewer";
import { FOCUS_RING } from "@/lib/focus";
import type { PrepQuestionOut, PrepQuestionWithJdOut } from "@career-copilot/types";
import Link from "next/link";
import { CaretLeft, CaretRight, Check, Flag } from "@phosphor-icons/react";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { QuestionCardsScene } from "@/components/ui/empty-scenes";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { TOPICS, inPracticeOrder, topicOf, usePractice } from "@/lib/interview";
import { settled, usePageReady } from "@/lib/reveal";
import { usePrepAccess } from "@/lib/prep-access";
import { PrepLocked } from "@/components/interview/PrepLocked";

export default function InterviewPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setPracticed, error: markError } = usePractice();

  const questionsQuery = useQuery<PrepQuestionOut[]>({
    queryKey: ["questions", sessionId],
    queryFn: () => apiClient.getQuestions(sessionId),
    // An answer being written since before a refresh arrives by itself.
    refetchInterval: (q) =>
      q.state.data?.some((x) => x.followups?.some((f) => f.writing && !f.answer)) ? 4000 : false,
  });
  // In the Interview Center's order, topic by topic.
  const questions = inPracticeOrder(questionsQuery.data ?? []);

  // Which job these are for — the Interview Center's list knows (and is
  // usually cached already).
  const myQuestionsQuery = useQuery<PrepQuestionWithJdOut[]>({
    queryKey: ["myQuestions"],
    queryFn: () => apiClient.getMyQuestions(),
  });
  const mine = myQuestionsQuery.data?.find((q) => q.session_id === sessionId);
  const jdTitle = mine?.jd_title ?? null;
  const jdId = searchParams.get("jd") ?? mine?.jd_id ?? null;
  const centerHref = jdId ? `/interview?jd=${encodeURIComponent(jdId)}` : "/interview";

  // Opened on the question the Interview Center linked to (?q=), and kept by
  // id: a place in the list moves when the list is fetched again.
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get("q"));
  const activeIndex = Math.max(0, questions.findIndex((q) => q.id === openId));

  // The job's title, the questions — already on the one linked to — and the
  // shell appear together (lib/reveal).
  const { locked, subscription, query: subscriptionState } = usePrepAccess();
  const ready = usePageReady(settled(myQuestionsQuery, subscriptionState) && (locked || settled(questionsQuery)));
  // Couldn't be loaded, which is not the same as not being there (404).
  const unreachable =
    questionsQuery.isError && !questionsQuery.data && (questionsQuery.error as { status?: number }).status !== 404;

  const active = questions[activeIndex];
  const topics = TOPICS.filter((t) => questions.some((q) => topicOf(q.topic) === t));
  const isLast = activeIndex === questions.length - 1;
  const practicedCount = questions.filter((q) => q.practiced_at).length;

  // The address follows, so a refresh comes back to this question and not
  // the one practice was opened on.
  const top = useRef<HTMLDivElement>(null);
  const open = useCallback(
    (q: PrepQuestionOut | undefined) => {
      if (!q) return;
      setOpenId(q.id);
      const url = new URL(window.location.href);
      url.searchParams.set("q", q.id);
      window.history.replaceState(null, "", url);
      // From under a long answer, the next question starts above the screen.
      requestAnimationFrame(() => {
        if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: "start" });
      });
    },
    [],
  );
  const previous = questions[activeIndex - 1];
  const next = questions[activeIndex + 1];

  // Arrow keys step through the questions on a keyboard.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      // Not from under an open question about credits.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "ArrowRight") open(next);
      if (e.key === "ArrowLeft") open(previous);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, previous]);

  if (ready && locked) {
    return (
      <Page>
        <PageHeader title="Interview Center" />
        <PrepLocked subscription={subscription} />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        back={{ label: "Interview Center", href: centerHref }}
        title={ready ? jdTitle ?? "Interview Prep" : <span aria-hidden className="skeleton inline-block h-[0.8em] w-64 max-w-full rounded-md" />}
        description={
          ready && questions.length === 0 ? undefined : ready ? (
            `${questions.length} question${questions.length === 1 ? "" : "s"} · ${practicedCount} practiced`
          ) : (
            <span aria-hidden className="skeleton inline-block h-[0.7em] w-44 rounded-md" />
          )
        }
      />

      {!ready ? (
        <div aria-hidden className="skeleton h-[26rem] rounded-2xl" />
      ) : unreachable ? (
        <ConnectionErrorBanner
          show
          onRetry={() => void questionsQuery.refetch()}
          isRetrying={questionsQuery.isFetching}
          message="Can't reach the server - these questions aren't loading. They are safe."
        />
      ) : questions.length === 0 ? (
        <Panel>
          <EmptyStage
            scene={<QuestionCardsScene />}
            tone="amber"
            title="No questions here"
            action={
              <button onClick={() => router.push(centerHref)} className={`${BTN_PRIMARY} ${BTN_MD}`}>
                Open the Interview Center
              </button>
            }
          >
            This set was replaced by a newer one, or removed. The job&apos;s current questions are in the
            Interview Center.
          </EmptyStage>
        </Panel>
      ) : (
        <div ref={top} className="flex min-w-0 scroll-mt-20 flex-col gap-md sm:gap-lg">
          {/* The topics, each with a bar per question under its name. */}
          <div role="tablist" aria-label="Topics" className="flex gap-3 sm:gap-lg">
            {topics.map((name) => {
              const own = questions.filter((q) => topicOf(q.topic) === name);
              const on = topicOf(active.topic) === name;
              return (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={`${name} (${own.length})`}
                  onClick={() => open(own[0])}
                  style={{ flexGrow: own.length }}
                  className={`flex min-w-fit basis-0 flex-col gap-sm rounded-md p-1 text-left text-label-sm transition-colors sm:text-label-md ${FOCUS_RING} ${
                    on ? "font-semibold text-on-surface" : "font-medium text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span className="whitespace-nowrap">{name}</span>
                  <Segments questions={own} activeId={active?.id} className="text-primary" />
                </button>
              );
            })}
          </div>
          <div className="flex flex-col gap-md">
            {active && (
              <>
                <QuestionCard
                  key={active.id}
                  question={active}
                  practiced={!!active.practiced_at}
                  position={`Question ${activeIndex + 1} of ${questions.length}`}
                />

                <div className="flex items-center gap-sm">
                  <button
                    onClick={() => open(previous)}
                    disabled={!previous}
                    aria-label="Previous question"
                    className={`${BTN_SECONDARY} h-11 w-11 text-label-md sm:w-auto sm:px-md`}
                  >
                    <CaretLeft size={16} /> <span className="hidden sm:inline">Previous</span>
                  </button>

                  {/* Saying an answer out loud is the practice — this records it. */}
                  <button
                    type="button"
                    onClick={() => void setPracticed(active, !active.practiced_at)}
                    aria-pressed={!!active.practiced_at}
                    title={active.practiced_at ? "Mark as not practiced" : undefined}
                    className={`${BTN_SECONDARY} h-11 min-w-0 flex-1 px-sm text-label-md sm:px-md ${
                      active.practiced_at ? "border-transparent! bg-primary-fixed! text-primary!" : ""
                    }`}
                  >
                    <Check size={16} weight={active.practiced_at ? "bold" : "regular"} />
                    {active.practiced_at ? "Practiced" : "Mark as practiced"}
                  </button>

                  {isLast ? (
                    <Link
                      href={centerHref}
                      className={`${BTN_PRIMARY} h-11 px-3 text-label-md sm:px-md`}
                    >
                      <Flag size={16} /> Finish
                    </Link>
                  ) : (
                    <button
                      onClick={() => open(next)}
                      aria-label="Next question"
                      className={`${BTN_PRIMARY} h-11 w-11 text-label-md sm:w-auto sm:px-lg`}
                    >
                      <span className="hidden sm:inline">Next</span> <CaretRight size={16} />
                    </button>
                  )}
                </div>
                {markError?.id === active.id && (
                  <p role="alert" className="-mt-xs sm:-mt-sm text-caption text-error">{markError.message}</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
