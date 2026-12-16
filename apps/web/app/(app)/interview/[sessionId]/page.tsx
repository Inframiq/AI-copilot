"use client";
import { use, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api-client";
import { QuestionCard, practiceSaveError } from "@/components/interview/QuestionCard";
import { Segments } from "@/components/interview/Interviewer";
import { FOCUS_RING } from "@/lib/focus";
import type { PrepQuestionOut, PrepQuestionWithJdOut } from "@career-copilot/types";
import Link from "next/link";
import { CaretLeft, CaretRight, Check, Flag } from "@phosphor-icons/react";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { QuestionCardsScene } from "@/components/ui/empty-scenes";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { settled, usePageReady } from "@/lib/reveal";

// Questions are walked topic by topic, in the Interview Center's tab order —
// the topics above the question group them that way, and Next stepping across topics in
// generation order made the open one jump back and forth.
const TOPIC_ORDER = ["Technical", "Behavioral", "HR & Culture"];
const topicRank = (t: string) => {
  const i = TOPIC_ORDER.indexOf(t);
  return i === -1 ? TOPIC_ORDER.length : i;
};

export default function InterviewPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [activeIndex, setActiveIndex] = useState(0);
  // A "Mark as practiced" that didn't save — shown under the buttons while
  // that question is on screen.
  const [markError, setMarkError] = useState<{ id: string; message: string } | null>(null);

  const questionsQuery = useQuery<PrepQuestionOut[]>({
    queryKey: ["questions", sessionId],
    queryFn: () => apiClient.getQuestions(sessionId),
  });
  const rawQuestions = questionsQuery.data ?? [];
  const questions = [...rawQuestions].sort(
    (a, b) => topicRank(a.topic) - topicRank(b.topic) || a.order_index - b.order_index,
  );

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

  // "Practice This Question" on the overview page links here with ?q=<id> —
  // jump straight to that question once the list loads, instead of always
  // landing on index 0 regardless of which one was clicked.
  const targetId = searchParams.get("q");
  const [jumped, setJumped] = useState(false);
  useEffect(() => {
    if (jumped || !targetId || questions.length === 0) return;
    const idx = questions.findIndex((q) => q.id === targetId);
    if (idx !== -1) setActiveIndex(idx);
    setJumped(true);
  }, [questions, targetId, jumped]);

  // The job's title, the questions — already on the one linked to — and the
  // shell appear together (lib/reveal).
  const ready = usePageReady(
    settled(questionsQuery, myQuestionsQuery) && (!targetId || jumped || rawQuestions.length === 0),
  );

  const active = questions[activeIndex];
  const topics = [...new Set(questions.map((q) => q.topic))];
  const isLast = activeIndex === questions.length - 1;
  const practicedCount = questions.filter((q) => q.practiced_at).length;

  // Arrow keys step through the questions on a keyboard.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "ArrowRight") setActiveIndex((i) => Math.min(questions.length - 1, i + 1));
      if (e.key === "ArrowLeft") setActiveIndex((i) => Math.max(0, i - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [questions.length]);

  async function markPracticed(qId: string) {
    const flip = (practiced_at: string | null) =>
      queryClient.setQueryData<PrepQuestionOut[]>(["questions", sessionId], (list) =>
        list?.map((q) => (q.id === qId ? { ...q, practiced_at } : q)),
      );
    setMarkError(null);
    flip(new Date().toISOString());
    try {
      const updated = await apiClient.markQuestionPracticed(qId);
      flip(updated.practiced_at);
    } catch (err) {
      console.error("Failed to mark question practiced:", err);
      flip(null);
      setMarkError({ id: qId, message: practiceSaveError() });
    } finally {
      queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
    }
  }

  return (
    <Page>
      <PageHeader
        back={{ label: "Interview Center", href: centerHref }}
        title={ready ? jdTitle ?? "Interview Prep" : <span aria-hidden className="skeleton inline-block h-[0.8em] w-64 max-w-full rounded-md" />}
        description={
          ready ? (
            `${questions.length} question${questions.length === 1 ? "" : "s"} · ${practicedCount} practiced`
          ) : (
            <span aria-hidden className="skeleton inline-block h-[0.7em] w-44 rounded-md" />
          )
        }
      />

      {!ready ? (
        <div aria-hidden className="skeleton h-[26rem] rounded-2xl" />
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
        <div className="flex min-w-0 flex-col gap-md sm:gap-lg">
          {/* The topics, each with a bar per question under its name. */}
          <div role="tablist" aria-label="Topics" className="flex gap-3 sm:gap-lg">
            {topics.map((name) => {
              const own = questions.filter((q) => q.topic === name);
              const on = active?.topic === name;
              return (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={`${name} (${own.length})`}
                  onClick={() => setActiveIndex(questions.findIndex((q) => q.topic === name))}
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
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    disabled={activeIndex === 0}
                    aria-label="Previous question"
                    className={`${BTN_SECONDARY} h-11 w-11 text-label-md sm:w-auto sm:px-md`}
                  >
                    <CaretLeft size={16} /> <span className="hidden sm:inline">Previous</span>
                  </button>

                  {/* Saying an answer out loud is the practice — this records it. */}
                  <button
                    onClick={() => markPracticed(active.id)}
                    disabled={!!active.practiced_at}
                    className={`${BTN_SECONDARY} h-11 flex-1 px-md text-label-md disabled:cursor-default disabled:border-transparent disabled:bg-primary-fixed disabled:text-primary disabled:opacity-100`}
                  >
                    <Check size={16} weight={active.practiced_at ? "bold" : "regular"} />
                    {active.practiced_at ? "Practiced" : "Mark as practiced"}
                  </button>

                  {isLast ? (
                    <Link
                      href={centerHref}
                      className={`${BTN_PRIMARY} h-11 px-md text-label-md`}
                    >
                      <Flag size={16} /> Finish
                    </Link>
                  ) : (
                    <button
                      onClick={() => setActiveIndex((i) => Math.min(questions.length - 1, i + 1))}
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
