"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ArrowsClockwise,
  CaretDown,
  CaretRight,
  Check,
  CircleNotch,
  X,
} from "@phosphor-icons/react";
import { toneStyle } from "@/components/ui/EmptyStage";
import { QuestionCardsScene } from "@/components/ui/empty-scenes";
import { apiClient } from "@/lib/api-client";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Page, PageHeader } from "@/components/ui/Page";
import { BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, PANEL, ROW } from "@/components/ui/controls";
import { settled, usePageReady } from "@/lib/reveal";
import { usePrepAccess } from "@/lib/prep-access";
import { PrepLocked } from "@/components/interview/PrepLocked";
import { useTailoringStore } from "@/stores/tailoring-store";
import {
  dismissPrepError, offerPrepQuestions, startPrepQuestions, usePrepQuestionsStore, useWatchPrepQuestions,
} from "@/stores/prep-questions-store";
import { Room, Segments, TopicCards } from "@/components/interview/Interviewer";
import { FOCUS_RING } from "@/lib/focus";
import { PrepQuestionsOffer } from "@/components/interview/PrepQuestionsOffer";
import { QuestionsWriting } from "@/components/interview/QuestionsWriting";
import { DoneNotice } from "@/components/ui/DoneNotice";
import { TOPICS, inPracticeOrder, topicOf, usePractice, type Topic } from "@/lib/interview";
import { PRICING } from "@/lib/pricing";
import { useNotice } from "@/lib/use-notice";
import type { PrepQuestionWithJdOut, JobDescription } from "@career-copilot/types";

export default function InterviewIndexPage() {
  const router    = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const storeSessionId = useTailoringStore((s) => s.sessionId);
  // JDs whose questions are being made right now (Save to JD or
  // Regenerate) → their titles, and why a last attempt failed.
  const pending = usePrepQuestionsStore((s) => s.pending);
  const prepErrors = usePrepQuestionsStore((s) => s.errors);

  const [activeTab, setActiveTab]     = useState<Topic>("Technical");
  // A mark that didn't save is said under its question.
  const { setPracticed, error: markError } = usePractice();
  const { notice, say } = useNotice();
  // Each JD's questions are their own page — one JD in view at a time, picked
  // from the switcher. Seeded from ?jd= so a link (or the practice page's
  // back link) lands on the right one; null = the default JD below.
  const [pickedJdId, setPickedJdId] = useState<string | null>(() => searchParams.get("jd"));

  // The in-memory tailoring store only knows about a session if tailoring
  // just ran in this browser tab — a reload, direct nav, or switching JDs
  // wipes it. Fall back to the user's actual most recent completed session
  // (real, JD-specific) for picking the job shown first.
  const latestSessionQuery = useQuery({
    queryKey: ["latestSession"],
    queryFn: () => apiClient.getLatestSession(),
    enabled: storeSessionId === null,
  });
  const latestSession = latestSessionQuery.data;
  const sessionId = storeSessionId ?? latestSession?.session_id ?? null;

  // Every question generated across every JD — one JD's worth at a time,
  // from its latest completed session — so the list below can be grouped
  // and filtered by JD instead of only ever showing the single most
  // recently active session.
  const myQuestionsQuery = useQuery<PrepQuestionWithJdOut[]>({
    queryKey: ["myQuestions"],
    queryFn: () => apiClient.getMyQuestions(),
  });
  const myQuestions = myQuestionsQuery.data ?? [];

  const jdsQuery = useQuery<JobDescription[]>({
    queryKey: ["jds"],
    queryFn:  () => apiClient.getJds(),
  });
  const jds = jdsQuery.data ?? [];
  // Sets begun before a refresh or in another tab show as being made here.
  useWatchPrepQuestions(jds);
  // For the prices shown, and whether this page is open to the account.
  const { locked, subscription, query: subscriptionState } = usePrepAccess();

  // The questions, the job switcher and the shell appear together
  // (lib/reveal). The latest session is only asked for when this tab's
  // store doesn't know one.
  const ready = usePageReady(
    settled(myQuestionsQuery, jdsQuery, subscriptionState) && (storeSessionId !== null || !latestSessionQuery.isPending),
  );
  const cost = subscription?.costs?.prep_questions ?? PRICING.costs.prepQuestions;

  // Nothing to show for a list, not merely a refresh of one that failed.
  const connectionError = (myQuestionsQuery.isError && !myQuestionsQuery.data) || (jdsQuery.isError && !jdsQuery.data);
  const isRetrying = myQuestionsQuery.isFetching || jdsQuery.isFetching;
  const retryAll = () => {
    myQuestionsQuery.refetch();
    jdsQuery.refetch();
  };

  // The JDs that have questions, for the switcher — deliberately not
  // apiClient.getJds() directly, since that would offer JDs with no
  // generated questions at all. Newest JD first (by the JD list's
  // created_at; a JD it doesn't know about keeps first-seen order).
  const jdCreatedAt = new Map(jds.map((j) => [j.id, j.created_at]));
  const jdOptions = [
    ...myQuestions
      .reduce((acc, q) => {
        const o = acc.get(q.jd_id) ?? { jd_id: q.jd_id, jd_title: q.jd_title, total: 0, practiced: 0 };
        o.total += 1;
        if (q.practiced_at) o.practiced += 1;
        return acc.set(q.jd_id, o);
      }, new Map<string, JdOption>())
      .values(),
  ].sort((a, b) => (jdCreatedAt.get(b.jd_id) ?? "").localeCompare(jdCreatedAt.get(a.jd_id) ?? ""));

  // The JD in view: the one picked (or linked via ?jd=) if it has questions,
  // else the one the latest run was for, else the newest.
  const latestRunJdId = myQuestions.find((q) => q.session_id === sessionId)?.jd_id;
  const selectedJd =
    jdOptions.find((o) => o.jd_id === pickedJdId) ??
    jdOptions.find((o) => o.jd_id === latestRunJdId) ??
    jdOptions[0] ??
    null;
  const selectedJdId = selectedJd?.jd_id ?? null;

  function selectJd(jdId: string) {
    setPickedJdId(jdId);
    router.replace(`/interview?jd=${encodeURIComponent(jdId)}`, { scroll: false });
  }

  // In flight: a first set for a JD that has none yet goes in the banner
  // ("they'll appear here"); a new set for a JD that has one shows on its
  // panel when it's selected, or in the banner when it isn't.
  const hasSet = new Set(jdOptions.map((o) => o.jd_id));
  const jdTitle = new Map(jds.map((j) => [j.id, j.title]));
  const firstSets = Object.entries(pending).filter(([id]) => !hasSet.has(id));
  // A first set that failed (the model was down, say) has no panel to show
  // its error on, so it used to vanish with the "preparing" banner.
  const firstSetErrors = Object.entries(prepErrors)
    .filter(([id]) => !hasSet.has(id) && !(id in pending))
    .map(([id, message]) => ({ id, title: jdTitle.get(id) ?? "", message }));
  // The job asked about, or the only thing there is to show: its set being
  // made (or not made) takes the page. Others are a line above it.
  const onStage = (id: string) => id === pickedJdId || !selectedJd;
  const making = firstSets.find(([id]) => onStage(id)) ?? null;
  const failed = (!making && firstSetErrors.find((e) => onStage(e.id))) || null;
  const stageId = making?.[0] ?? failed?.id ?? null;
  const preparing = firstSets.filter(([id]) => id !== stageId).map(([, title]) => title);
  // Jobs with a tailored résumé saved but no set yet: their questions are
  // made here on request too (a "Not now" after the save isn't final).
  // Newest first, like the switcher. A job has at most one set, so a job
  // with one never shows here — and the server holds to that as well.
  const readyJds = jds
    .filter((j) => !!j.tailored_resume_id && !hasSet.has(j.id) && !(j.id in pending))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  const askToGenerate = (j: JobDescription) => {
    // Selected now, so its questions are on screen the moment they exist.
    selectJd(j.id);
    offerPrepQuestions({ jdId: j.id, sessionId: null, title: j.title, asked: true });
  };
  // Linked here for a job with no set yet (e.g. "Open interview prep" from
  // the JD page): say so first, rather than show another job's questions.
  // Not while its own "Make interview questions?" is open.
  const offerOpenFor = usePrepQuestionsStore((s) => s.offer?.jdId ?? null);
  const linkedReady =
    readyJds.find((j) => j.id === pickedJdId && j.id !== offerOpenFor && j.id !== stageId) ?? null;
  // Linked here for a job with nothing to make questions from yet (moved to
  // Interview without a saved résumé): another job's used to show unexplained.
  const linkedUnsaved = jds.find((j) => j.id === pickedJdId && !j.tailored_resume_id && !hasSet.has(j.id)) ?? null;

  const regeneratingElsewhere = Object.entries(pending)
    .filter(([id]) => hasSet.has(id) && id !== selectedJdId)
    .map(([, title]) => title);

  // A set that was being made and now is there: say so, whichever job is open.
  const wasPending = useRef<Record<string, string>>({});
  useEffect(() => {
    for (const [id, title] of Object.entries(wasPending.current)) {
      if (!(id in pending) && !(id in prepErrors) && hasSet.has(id)) {
        say(title ? `Questions ready for ${title}` : "Questions ready");
      }
    }
    // One that has gone but isn't in the list yet is kept until it is.
    wasPending.current = {
      ...Object.fromEntries(
        Object.entries(wasPending.current).filter(([id]) => !hasSet.has(id) && !(id in pending) && !(id in prepErrors)),
      ),
      ...pending,
    };
    // hasSet is worked out from the questions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, prepErrors, myQuestions.length, say]);

  function regenerate() {
    if (!selectedJd) return;
    void startPrepQuestions(queryClient, selectedJd.jd_id, { title: selectedJd.jd_title, regenerate: true });
  }

  // The selected JD's questions — everything below the switcher derives
  // from this, not myQuestions directly. In the order they are practised:
  // by tab, then as written.
  const scopedQuestions = inPracticeOrder(myQuestions.filter((q) => q.jd_id === selectedJdId));
  // The saved résumé was edited after this set was written from it.
  const resumeChanged = scopedQuestions.some((q) => q.resume_changed);
  // Written follow-up answers are paid for, and a new set replaces them.
  const answeredFollowups = scopedQuestions.reduce(
    (n, q) => n + (q.followups ?? []).filter((f) => f.answer).length,
    0,
  );

  const practiceSessionId = scopedQuestions[0]?.session_id ?? null;
  const firstUnpracticed = scopedQuestions.find((q) => !q.practiced_at);
  const practiceHref = (sid: string, qId?: string) =>
    `/interview/${sid}?${qId ? `q=${qId}&` : ""}jd=${encodeURIComponent(selectedJdId ?? "")}`;

  // Practice progress — real, persisted server-side (PrepQuestion.practiced_at).
  const answeredSet   = new Set(myQuestions.filter((q) => q.practiced_at).map((q) => q.id));

  const tabCounts: Record<Topic, number> = {
    Technical:     scopedQuestions.filter((q) => topicOf(q.topic) === "Technical").length,
    Behavioral:    scopedQuestions.filter((q) => topicOf(q.topic) === "Behavioral").length,
    "HR & Culture": scopedQuestions.filter((q) => topicOf(q.topic) === "HR & Culture").length,
  };

  // The tab picked, unless this job has nothing under it: then its first
  // topic that has questions (a job with no Technical questions used to
  // open on "No Technical questions").
  const shownTab: Topic = tabCounts[activeTab] > 0 ? activeTab : TOPICS.find((t) => tabCounts[t] > 0) ?? activeTab;
  const tabQuestions = scopedQuestions.filter((q) => topicOf(q.topic) === shownTab);

  // Both lists have to have loaded: one that failed used to read as "No
  // interview questions yet", as though they had been lost.
  const nothingYet =
    myQuestionsQuery.isSuccess && jdsQuery.isSuccess && !selectedJd && !stageId && readyJds.length === 0;

  if (!ready) {
    return (
      <Page>
        <PageHeader
          title="Interview Center"
          description={<span aria-hidden className="skeleton inline-block h-[0.8em] w-80 max-w-full rounded-md" />}
        />
        <div aria-hidden className="skeleton h-[400px] rounded-2xl" />
        <div aria-hidden className="skeleton h-72 rounded-2xl" />
      </Page>
    );
  }

  if (locked) {
    return (
      <Page>
        <PageHeader title="Interview Center" description="Practice questions for each job, built from the résumé you saved for it." />
        <PrepLocked subscription={subscription} />
      </Page>
    );
  }

  return (
    <Page>
      <ConnectionErrorBanner
        show={connectionError}
        onRetry={retryAll}
        isRetrying={isRetrying}
        message="Can't reach the server - your interview questions aren't loading. They are safe."
      />

      <PageHeader title="Interview Center" description="Practice questions for each job, built from the résumé you saved for it." />

      {/* A Save to JD just started making questions; the list refreshes the
          moment they exist, so say so rather than show an empty page. */}
      {preparing.length > 0 && (
        <Notice tone="working">
          Preparing interview questions
          {preparing.length === 1 && preparing[0] ? ` for ${preparing[0]}` : ""} - they&apos;ll be here in about a
          minute.
        </Notice>
      )}
      {firstSetErrors.filter((e) => e.id !== stageId).map((e) => (
        <div
          key={e.id}
          role="alert"
          className="flex flex-wrap items-center gap-x-sm gap-y-xs rounded-xl border border-error/25 bg-error-container/40 py-sm pl-md pr-sm text-body-sm text-on-surface"
        >
          <span className="min-w-0 flex-1 basis-60">
            No questions made{e.title ? ` for ${e.title}` : ""}: {e.message}
          </span>
          <button
            type="button"
            onClick={() => void startPrepQuestions(queryClient, e.id, { title: e.title })}
            className={`${BTN_SECONDARY} ${BTN_SM}`}
          >
            Try again · {cost} credits
          </button>
          <button
            type="button"
            onClick={() => dismissPrepError(e.id)}
            aria-label="Dismiss"
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/5 ${FOCUS_RING}`}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {regeneratingElsewhere.length > 0 && (
        <Notice tone="working">Making a new set of questions for {regeneratingElsewhere.join(", ")}.</Notice>
      )}
      <PrepQuestionsOffer here />
      <DoneNotice text={notice} />

      {stageId && (
        <QuestionsWriting
          key={stageId}
          title={making?.[1] || jdTitle.get(stageId) || "Interview questions"}
          failure={
            failed && {
              message: failed.message,
              cost,
              jobHref: `/jd/${failed.id}`,
              onRetry: () => void startPrepQuestions(queryClient, failed.id, { title: failed.title }),
            }
          }
        />
      )}
      {/* The set takes a minute; another job's is there to practice. */}
      {stageId && selectedJd && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              if (failed) dismissPrepError(failed.id);
              selectJd(selectedJd.jd_id);
            }}
            className={`${BTN_SECONDARY} ${BTN_MD} min-w-0 max-w-full`}
          >
            <span className="truncate">
              {making ? "Meanwhile, practice" : "Practice"} {selectedJd.jd_title}
            </span>
            <ArrowRight size={14} className="shrink-0" />
          </button>
        </div>
      )}

      {linkedReady && (
        <section
          aria-label="No questions for this job yet"
          className="flex flex-col sm:flex-row sm:items-center gap-sm rounded-xl border border-primary/25 bg-primary-fixed/40 px-md py-sm"
        >
          <p className="min-w-0 flex-1 text-body-sm text-on-surface">
            No interview questions for <span className="font-medium">{linkedReady.title}</span> yet. They&apos;re built
            from the résumé saved for it.
          </p>
          <button
            type="button"
            onClick={() => askToGenerate(linkedReady)}
            className={`${BTN_PRIMARY} ${BTN_SM}`}
          >
            Make questions · {cost} credits
          </button>
        </section>
      )}

      {linkedUnsaved && (
        <section
          aria-label="No questions for this job yet"
          className="flex flex-col gap-sm rounded-xl border border-primary/25 bg-primary-fixed/40 px-md py-sm sm:flex-row sm:items-center"
        >
          <p className="min-w-0 flex-1 text-body-sm text-on-surface">
            No interview questions for <span className="font-medium">{linkedUnsaved.title}</span> yet. Tailor a résumé
            to it and save it to the job first.
          </p>
          <Link href={`/jd/${linkedUnsaved.id}`} className={`${BTN_PRIMARY} ${BTN_SM}`}>
            Open the job
          </Link>
        </section>
      )}

      {nothingYet && <EmptyState onStart={() => router.push("/jd")} />}

      {!selectedJd && !stageId && readyJds.length > 0 && (
        <ReadyForQuestions jds={readyJds} cost={cost} onGenerate={askToGenerate} />
      )}

      {selectedJd && !stageId && (
        <>
          <JobPanel
            key={selectedJd.jd_id}
            options={jdOptions}
            selected={selectedJd}
            questions={scopedQuestions}
            onSelect={selectJd}
            regenerating={selectedJd.jd_id in pending}
            practiceHref={
              practiceSessionId ? practiceHref(practiceSessionId, firstUnpracticed?.id) : null
            }
          />
          <section aria-label="Questions">
            <TopicCards
              topics={TOPICS.map((name) => ({ name, count: tabCounts[name] }))}
              active={shownTab}
              onPick={setActiveTab}
            />
            <div className={`${PANEL} mt-3 overflow-hidden`}>
            <ol className="divide-y divide-line">
              {tabQuestions.map((q) => {
                const isPracticed = answeredSet.has(q.id);
                return (
                  <li key={q.id}>
                    <div className={`flex items-start ${ROW}`}>
                      <button
                        type="button"
                        onClick={() => void setPracticed(q, !isPracticed)}
                        aria-pressed={isPracticed}
                        aria-label={`Practiced: ${q.question}`}
                        title={isPracticed ? "Mark as not practiced" : "Mark as practiced"}
                        className={`group/tick shrink-0 rounded-full py-md pl-md pr-3 sm:pl-lg ${FOCUS_RING}`}
                      >
                        <span
                          className={`grid h-6 w-6 place-items-center rounded-full transition-colors ${
                            isPracticed
                              ? "bg-primary text-white"
                              : "border-2 border-outline-variant text-transparent group-hover/tick:border-primary group-hover/tick:text-primary"
                          }`}
                        >
                          <Check size={13} weight="bold" />
                        </span>
                      </button>
                      <Link
                        href={practiceHref(q.session_id, q.id)}
                        className={`flex min-w-0 flex-1 items-start gap-md rounded-lg py-md pr-md sm:pr-lg ${FOCUS_RING}`}
                      >
                        <span className={`min-w-0 flex-1 text-body-md ${isPracticed ? "text-on-surface-variant" : "text-on-surface"}`}>
                          {q.question}
                        </span>
                        <CaretRight size={16} aria-hidden className="mt-1 shrink-0 text-outline" />
                      </Link>
                    </div>
                    {markError?.id === q.id && (
                      <p role="alert" className="pb-md pl-[calc(var(--spacing-md)+36px)] pr-md text-caption text-error sm:pl-[calc(var(--spacing-lg)+36px)]">{markError.message}</p>
                    )}
                  </li>
                );
              })}
            </ol>
            <SetActions
              key={selectedJd.jd_id}
              selected={selectedJd}
              onRegenerate={regenerate}
              regenerating={selectedJd.jd_id in pending}
              error={prepErrors[selectedJd.jd_id] ?? null}
              cost={cost}
              resumeChanged={resumeChanged}
              answeredFollowups={answeredFollowups}
            />
            </div>
          </section>

          {readyJds.length > 0 && <ReadyForQuestions jds={readyJds} cost={cost} onGenerate={askToGenerate} />}
        </>
      )}
    </Page>
  );
}

function Notice({ tone, children }: { tone: "working"; children: React.ReactNode }) {
  return (
    <div
      role="status"
      data-tone={tone}
      className="flex items-center gap-sm rounded-xl border border-primary/20 bg-primary-fixed/40 px-md py-sm text-body-sm text-on-surface"
    >
      <CircleNotch size={16} className="shrink-0 animate-spin text-primary motion-reduce:animate-none" />
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** Nothing to practise yet: the three steps that get there. A real sequence,
 * so numbered. */
function EmptyState({ onStart }: { onStart: () => void }) {
  const steps = [
    ["Analyze a job", "Paste the posting into the JD Analyzer."],
    ["Tailor and save", "Tailor your résumé to it, then Save to JD."],
    ["Make questions", "Choose Make questions. They're built from that résumé and role."],
  ];
  return (
    <section className={`${PANEL} p-md sm:p-lg`}>
      <div aria-hidden style={toneStyle("amber")} className="relative h-44 overflow-hidden rounded-xl bg-(--ground) sm:h-60">
        <QuestionCardsScene />
      </div>
      <h2 className="mt-lg text-headline-md text-on-surface">No interview questions yet</h2>
      <ol className="mt-md grid grid-cols-1 gap-md sm:grid-cols-3 sm:gap-lg">
        {steps.map(([title, detail], i) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden className="tabular font-display text-[26px] font-semibold leading-none tracking-[-0.03em] text-[#c9651c]">{i + 1}</span>
            <span className="min-w-0">
              <span className="block text-label-md font-semibold text-on-surface">{title}</span>
              <span className="mt-0.5 block text-body-sm text-on-surface-variant">{detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <button
        onClick={onStart}
        className={`${BTN_PRIMARY} ${BTN_MD} mt-lg`}
      >
        Go to JD Analyzer <ArrowRight size={14} />
      </button>
    </section>
  );
}

/** How many of those jobs show before "Show all". */
const READY_SHOWN = 3;

/** Jobs whose saved résumé has no question set yet, each one click from the
 * same "Make interview questions?" the Studio asks after a save. */
function ReadyForQuestions({
  jds,
  cost,
  onGenerate,
}: {
  jds: JobDescription[];
  cost: number;
  onGenerate: (jd: JobDescription) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? jds : jds.slice(0, READY_SHOWN);
  return (
    <section aria-labelledby="ready-for-questions" className={`${PANEL} p-md sm:p-lg`}>
      <h2 id="ready-for-questions" className="text-label-md font-semibold text-on-surface">
        Ready for interview questions
      </h2>
      <p className="mt-0.5 text-body-sm text-on-surface-variant">{cost} credits for each job.</p>
      <ul className="mt-sm flex flex-col divide-y divide-line">
        {shown.map((j) => (
          <li key={j.id} className="flex items-center gap-md py-sm last:pb-0">
            <Link
              href={`/jd/${j.id}`}
              className={`min-w-0 flex-1 rounded-md text-body-sm text-on-surface hover:text-primary hover:underline ${FOCUS_RING}`}
            >
              {j.title}
            </Link>
            <button
              type="button"
              onClick={() => onGenerate(j)}
              aria-label={`Generate interview questions for ${j.title}`}
              className={`${BTN_SECONDARY} ${BTN_SM}`}
            >
              Generate
            </button>
          </li>
        ))}
      </ul>
      {jds.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className={`${BTN_QUIET} ${BTN_SM} -ml-3 mt-sm`}>
          Show all {jds.length}
        </button>
      )}
    </section>
  );
}

/** What a new set throws away, for Regenerate's confirmation. */
function regenerateLosses(practiced: number, answeredFollowups: number): string {
  const lost = [
    practiced > 0 ? `practice progress (${practiced} done)` : null,
    answeredFollowups > 0
      ? `${answeredFollowups} written follow-up answer${answeredFollowups !== 1 ? "s" : ""}`
      : null,
  ].filter(Boolean);
  return lost.length > 0 ? ` This JD's ${lost.join(" and ")} will be lost.` : "";
}

type JdOption = { jd_id: string; jd_title: string; total: number; practiced: number };

/** The job in view, how far its practice has got, and the way in. */
function JobPanel({
  options,
  selected,
  questions,
  onSelect,
  regenerating,
  practiceHref,
}: {
  options: JdOption[];
  selected: JdOption;
  questions: PrepQuestionWithJdOut[];
  onSelect: (jdId: string) => void;
  regenerating: boolean;
  practiceHref: string | null;
}) {
  const allDone = selected.total > 0 && selected.practiced === selected.total;

  return (
    <Room className="rounded-2xl">
      <div className="flex flex-col justify-center gap-md p-md pt-32 sm:p-lg sm:pt-36 md:min-h-[280px] md:max-w-[50%] md:p-xl md:pr-0">
        <h2 className="line-clamp-3 text-balance font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] sm:text-[28px]">
          {selected.jd_title}
        </h2>
        <div className="flex items-center gap-md">
          <Segments questions={questions} className="max-w-[180px]" />
          <span className="tabular shrink-0 text-label-sm font-medium text-white/85">
            {selected.practiced} of {selected.total} practiced
          </span>
        </div>
        <div className="mt-xs flex flex-wrap items-center gap-sm">
          {practiceHref && !regenerating && (
            <Link
              href={practiceHref}
              className={`inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl bg-white px-lg text-label-md font-semibold text-on-primary-fixed transition-colors hover:bg-primary-fixed ${FOCUS_RING}`}
            >
              {allDone ? "Practice again" : selected.practiced > 0 ? "Continue practice" : "Start practice"}
            </Link>
          )}
          {options.length > 1 && (
            // The list is the browser's own, under words that say what it does:
            // the job's name is already the heading.
            <span className="relative inline-flex h-11 items-center gap-xs rounded-xl px-3 text-label-md font-medium text-white/90 transition-colors hover:bg-white/12 has-focus-visible:outline-2 has-focus-visible:outline-white">
              <span aria-hidden>Change job</span>
              <CaretDown size={14} weight="bold" aria-hidden />
              <select
                aria-label="Questions for"
                value={selected.jd_id}
                onChange={(e) => onSelect(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 [&>option]:bg-white [&>option]:text-on-surface"
              >
                {options.map((o) => (
                  <option key={o.jd_id} value={o.jd_id}>
                    {o.jd_title}
                  </option>
                ))}
              </select>
            </span>
          )}
        </div>
      </div>
    </Room>
  );
}

/**
 * What can be done with the set, at the foot of its list. Regenerate asks
 * first, inline: it replaces the set (and its practice) and costs credits.
 */
function SetActions({
  selected,
  onRegenerate,
  regenerating,
  error,
  cost,
  resumeChanged,
  answeredFollowups,
}: {
  selected: JdOption;
  onRegenerate: () => void;
  regenerating: boolean;
  error: string | null;
  cost: number;
  resumeChanged: boolean;
  answeredFollowups: number;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-sm border-t border-line px-md py-3 sm:px-lg">
      {confirming ? (
        <div className="flex flex-col gap-md py-xs sm:flex-row sm:items-center sm:justify-between">
          <p className="text-body-sm text-on-surface">
            Replace these {selected.total} questions with a new set?{" "}
            <span className="text-on-surface-variant">
              Costs {cost} credit{cost !== 1 ? "s" : ""}.
              {regenerateLosses(selected.practiced, answeredFollowups)}
            </span>
          </p>
          <div className="flex shrink-0 gap-sm">
            <button type="button" onClick={() => setConfirming(false)} className={`${BTN_SECONDARY} ${BTN_MD}`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                onRegenerate();
              }}
              className={`${BTN_PRIMARY} ${BTN_MD}`}
            >
              Regenerate · {cost} credits
            </button>
          </div>
        </div>
      ) : (
        <>
          {error && !regenerating && (
            <p role="alert" className="text-body-sm text-error">{error}</p>
          )}
          {regenerating ? (
            <p role="status" className="text-body-sm text-on-surface-variant">
              Writing a new set - these questions stay until it&apos;s ready.
            </p>
          ) : (
            resumeChanged && (
              <p className="text-body-sm text-on-surface-variant">
                The résumé for this job was edited after these questions were made. Regenerate to match it.
              </p>
            )
          )}
          <div className="-mx-3 flex items-center gap-xs">
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={regenerating}
              className={`${BTN_QUIET} ${BTN_SM}`}
            >
              {regenerating ? (
                <CircleNotch size={14} className="animate-spin motion-reduce:animate-none" />
              ) : (
                <ArrowsClockwise size={14} />
              )}
              {regenerating ? "Regenerating…" : "Regenerate"}
            </button>
            <Link href={`/jd/${selected.jd_id}`} className={`${BTN_QUIET} ${BTN_SM}`}>
              View JD
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
