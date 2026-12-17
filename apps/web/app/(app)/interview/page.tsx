"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ArrowsClockwise,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  CircleNotch,
  Microphone,
  X,
} from "@phosphor-icons/react";
import { toneStyle } from "@/components/ui/EmptyStage";
import { QuestionCardsScene } from "@/components/ui/empty-scenes";
import { apiClient } from "@/lib/api-client";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { Page, PageHeader } from "@/components/ui/Page";
import { BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import { useTailoringStore } from "@/stores/tailoring-store";
import {
  dismissPrepError, offerPrepQuestions, startPrepQuestions, usePrepQuestionsStore, useWatchPrepQuestions,
} from "@/stores/prep-questions-store";
import { Room, Segments, TopicCards } from "@/components/interview/Interviewer";
import { FOCUS_RING } from "@/lib/focus";
import { PrepQuestionsOffer } from "@/components/interview/PrepQuestionsOffer";
import { questionSource } from "@/components/interview/QuestionCard";
import { QuestionsWriting } from "@/components/interview/QuestionsWriting";
import { DoneNotice } from "@/components/ui/DoneNotice";
import { TOPICS, inPracticeOrder, topicOf, usePractice, type Topic } from "@/lib/interview";
import { PRICING } from "@/lib/pricing";
import { useNotice } from "@/lib/use-notice";
import type { PrepQuestionWithJdOut, JobDescription, Subscription } from "@career-copilot/types";

export default function InterviewIndexPage() {
  const router    = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const storeSessionId = useTailoringStore((s) => s.sessionId);
  const storeMatchedSkills = useTailoringStore((s) => s.matchedSkills);
  const storeMissingSkills = useTailoringStore((s) => s.missingSkills);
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
  // (real, JD-specific) for picking the job shown first and the focus-skill
  // fallback below.
  const latestSessionQuery = useQuery({
    queryKey: ["latestSession"],
    queryFn: () => apiClient.getLatestSession(),
    enabled: storeSessionId === null,
  });
  const latestSession = latestSessionQuery.data;
  const sessionId = storeSessionId ?? latestSession?.session_id ?? null;
  // The JD the latest run was for, when known without the questions list.
  const latestRunJdIdFromSession = storeSessionId ? null : latestSession?.jd_id ?? null;
  const matchedSkills = storeSessionId ? storeMatchedSkills : latestSession?.matched_skills ?? storeMatchedSkills;
  const missingSkills = storeSessionId ? storeMissingSkills : latestSession?.missing_skills ?? storeMissingSkills;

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
  // Only for the prices shown — the server charges what it charges.
  const { data: subscription } = useQuery<Subscription>(subscriptionQuery);

  // The questions, the job switcher and the shell appear together
  // (lib/reveal). The latest session is only asked for when this tab's
  // store doesn't know one.
  const ready = usePageReady(
    settled(myQuestionsQuery, jdsQuery) && (storeSessionId !== null || !latestSessionQuery.isPending),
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
  const answeredCount = answeredSet.size;

  const tabCounts: Record<Topic, number> = {
    Technical:     scopedQuestions.filter((q) => topicOf(q.topic) === "Technical").length,
    Behavioral:    scopedQuestions.filter((q) => topicOf(q.topic) === "Behavioral").length,
    "HR & Culture": scopedQuestions.filter((q) => topicOf(q.topic) === "HR & Culture").length,
  };

  // Focus, for the JD on screen: the résumé skills its deep-dive ("overlap")
  // questions build on, and the skill gaps its "gap" questions cover — still
  // unpracticed ones first. Chips are skill names; a basis is sometimes a
  // whole phrase ("root cause analysis of production errors"), which doesn't
  // read as one — skip those.
  const unique = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter((x) => x && x.length <= 32))];
  const overlapSkills = unique(
    scopedQuestions.filter((q) => q.source === "overlap").map((q) => q.basis.split(" - ")[0]),
  );
  const gapQs = scopedQuestions.filter((q) => q.source === "gap");
  const gapSkills = unique([
    ...gapQs.filter((q) => !answeredSet.has(q.id)).map((q) => q.basis),
    ...gapQs.map((q) => q.basis),
  ]);
  // The latest run's matched/missing skills only describe its own JD.
  const runIsForThisJd = !selectedJdId || latestRunJdIdFromSession === selectedJdId;
  const strengths = (overlapSkills.length > 0 ? overlapSkills : runIsForThisJd ? matchedSkills : []).slice(0, 4);
  const focus = (gapSkills.length > 0 ? gapSkills : runIsForThisJd ? missingSkills : []).slice(0, 4);

  // The tab picked, unless this job has nothing under it: then its first
  // topic that has questions (a job with no Technical questions used to
  // open on "No Technical questions").
  const shownTab: Topic = tabCounts[activeTab] > 0 ? activeTab : TOPICS.find((t) => tabCounts[t] > 0) ?? activeTab;
  const tabQuestions = scopedQuestions.filter((q) => topicOf(q.topic) === shownTab);

  const summary = selectedJd
    ? `${jdOptions.length} job${jdOptions.length !== 1 ? "s" : ""} with questions · ${answeredCount} of ${myQuestions.length} practiced`
    : "Questions for each job you apply to, built from the résumé you saved for it.";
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

  return (
    <Page>
      <ConnectionErrorBanner
        show={connectionError}
        onRetry={retryAll}
        isRetrying={isRetrying}
        message="Can't reach the server - your interview questions aren't loading. They are safe."
      />

      <PageHeader title="Interview Center" description={summary} />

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
            onRegenerate={regenerate}
            regenerating={selectedJd.jd_id in pending}
            error={prepErrors[selectedJd.jd_id] ?? null}
            cost={cost}
            resumeChanged={resumeChanged}
            answeredFollowups={answeredFollowups}
            practiceHref={
              practiceSessionId ? practiceHref(practiceSessionId, firstUnpracticed?.id) : null
            }
          />
        <div className="flex flex-col gap-section lg:flex-row lg:items-start lg:gap-lg">
          <div className="flex min-w-0 flex-1 flex-col gap-section">
            {/* Phones: the side column's content, compact, above the questions
                rather than after all of them. */}
            <div className="lg:hidden flex flex-col gap-sm">
              {readyJds.length > 0 && (
                <ReadyForQuestions jds={readyJds} cost={cost} onGenerate={askToGenerate} compact />
              )}
              <FocusChips strengths={strengths} focus={focus} compact />
            </div>

            <section aria-label="Questions">
              <TopicCards
                topics={TOPICS.map((name) => ({
                  name,
                  questions: scopedQuestions.filter((q) => topicOf(q.topic) === name),
                }))}
                active={shownTab}
                onPick={setActiveTab}
              />
              {tabQuestions.length > 0 ? (
                <ol className={`${PANEL} mt-3 divide-y divide-line overflow-hidden`}>
                  {tabQuestions.map((q) => {
                    const isPracticed = answeredSet.has(q.id);
                    return (
                      <li key={q.id} className="flex items-start gap-3 p-md transition-colors hover:bg-surface-container-low sm:gap-md sm:p-lg">
                        {/* The tick is the state; the words for it are beside the button. */}
                        <span
                          aria-hidden
                          className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                            isPracticed ? "bg-primary text-white" : "border-2 border-outline-variant"
                          }`}
                        >
                          {isPracticed && <Check size={13} weight="bold" />}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between xl:gap-lg">
                          <div className="min-w-0">
                          <p className="text-[16px] font-semibold leading-snug text-on-surface">{q.question}</p>
                          <p className="mt-1 text-label-sm font-normal text-on-surface-variant">
                            {questionSource(q.source).label}
                            {q.basis && `: ${q.basis}`}
                          </p>
                          {markError?.id === q.id && (
                            <p role="alert" className="mt-xs text-caption text-error">{markError.message}</p>
                          )}
                          </div>
                          <div className="flex shrink-0 items-center gap-xs xl:flex-row-reverse">
                            <button
                              onClick={() => router.push(practiceHref(q.session_id, q.id))}
                              className={`${BTN_SECONDARY} ${BTN_SM}`}
                            >
                              Practice
                            </button>
                            <button
                              type="button"
                              onClick={() => void setPracticed(q, !isPracticed)}
                              aria-pressed={isPracticed}
                              title={isPracticed ? "Mark as not practiced" : undefined}
                              className={`${BTN_QUIET} ${BTN_SM} ${isPracticed ? "text-primary" : ""}`}
                            >
                              {isPracticed ? "Practiced" : "Mark as practiced"}
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <div className={`${PANEL} mt-3 px-md py-xl text-center`}>
                  <p className="text-label-md font-semibold text-on-surface">No {shownTab} questions for this job</p>
                  <p className="mt-xs text-body-sm text-on-surface-variant">This set focuses on the other topics.</p>
                </div>
              )}
            </section>
          </div>

          <aside className="hidden w-80 shrink-0 flex-col gap-3 lg:flex">
            {readyJds.length > 0 && <ReadyForQuestions jds={readyJds} cost={cost} onGenerate={askToGenerate} />}
            <FocusChips strengths={strengths} focus={focus} />
          </aside>
        </div>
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

/** The résumé skills this job's questions build on, and the gaps they
 * cover — what to practise first. */
function FocusChips({ strengths, focus, compact = false }: { strengths: string[]; focus: string[]; compact?: boolean }) {
  if (strengths.length === 0 && focus.length === 0) return null;
  const chip = "inline-flex items-center rounded-md px-sm py-0.5 text-label-sm font-medium";
  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-xs">
        <span className="text-caption text-on-surface-variant">{focus.length > 0 ? "Prepare:" : "Strengths:"}</span>
        {focus.map((t) => (
          <span key={`f-${t}`} className={`${chip} jd-chip-need`}>{t}</span>
        ))}
        {strengths.map((t) => (
          <span key={`s-${t}`} className={`${chip} jd-chip-have`}>{t}</span>
        ))}
      </div>
    );
  }
  return (
    <section className={`${PANEL} flex flex-col gap-md p-lg`}>
      {focus.length > 0 && (
        <div>
          <h3 className="flex items-center gap-xs text-label-md font-semibold text-on-surface">
            Gaps to prepare
            <InfoTooltip text="Skills this job wants that your résumé doesn't show yet - practice their questions first." />
          </h3>
          <div className="mt-sm flex flex-wrap gap-xs">
            {focus.map((t) => (
              <span key={t} className={`${chip} jd-chip-need`}>{t}</span>
            ))}
          </div>
        </div>
      )}
      {strengths.length > 0 && (
        <div>
          <h3 className="flex items-center gap-xs text-label-md font-semibold text-on-surface">
            Strengths
            <InfoTooltip text="Skills your résumé already shows for this job - the ones its deep-dive questions build on." />
          </h3>
          <div className="mt-sm flex flex-wrap gap-xs">
            {strengths.map((t) => (
              <span key={t} className={`${chip} jd-chip-have`}>{t}</span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** Jobs whose saved résumé has no question set yet, each one click from the
 * same "Make interview questions?" the Studio asks after a save. */
function ReadyForQuestions({
  jds,
  cost,
  onGenerate,
  compact = false,
}: {
  jds: JobDescription[];
  cost: number;
  onGenerate: (jd: JobDescription) => void;
  compact?: boolean;
}) {
  return (
    <section
      aria-labelledby={compact ? undefined : "ready-for-questions"}
      aria-label={compact ? "Ready for interview questions" : undefined}
      className={`${PANEL} flex flex-col ${compact ? "px-md py-sm" : "gap-sm p-lg"}`}
    >
      {!compact && (
        <div>
          <h3 id="ready-for-questions" className="text-label-md font-semibold text-on-surface">
            Ready for interview questions
          </h3>
          <p className="mt-xs text-caption text-on-surface-variant">
            A tailored résumé is saved to these jobs. Questions are built from it.
          </p>
        </div>
      )}
      <ul className="flex flex-col divide-y divide-line">
        {jds.map((j) => (
          <li key={j.id} className="flex items-center gap-sm py-sm first:pt-0 last:pb-0">
            <Link
              href={`/jd/${j.id}`}
              className={`min-w-0 flex-1 text-body-sm text-on-surface hover:text-primary hover:underline ${compact ? "truncate" : ""}`}
            >
              {compact && <span className="text-on-surface-variant">Ready: </span>}
              {j.title}
              {!compact && <span className="block text-caption text-on-surface-variant">{cost} credits</span>}
            </Link>
            <button
              type="button"
              onClick={() => onGenerate(j)}
              aria-label={`Generate interview questions for ${j.title}`}
              className={`${BTN_SECONDARY} ${BTN_SM}`}
            >
              {compact ? `Generate · ${cost} credits` : "Generate"}
            </button>
          </li>
        ))}
      </ul>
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

/**
 * The job in view: which one (the switcher), how far its practice has got
 * and the next question to answer. Regenerate asks first, inline: it replaces
 * the set (and its practice) and costs credits.
 */
function JobPanel({
  options,
  selected,
  questions,
  onSelect,
  onRegenerate,
  regenerating,
  error,
  cost,
  resumeChanged,
  answeredFollowups,
  practiceHref,
}: {
  options: JdOption[];
  selected: JdOption;
  questions: PrepQuestionWithJdOut[];
  onSelect: (jdId: string) => void;
  onRegenerate: () => void;
  regenerating: boolean;
  error: string | null;
  cost: number;
  resumeChanged: boolean;
  answeredFollowups: number;
  practiceHref: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const index = options.findIndex((o) => o.jd_id === selected.jd_id);
  const many = options.length > 1;
  const allDone = selected.total > 0 && selected.practiced === selected.total;
  const next = questions.find((q) => !q.practiced_at) ?? null;
  const ghost =
    "inline-flex h-11 shrink-0 items-center justify-center gap-sm whitespace-nowrap rounded-xl text-label-md font-medium text-white/85 transition-colors hover:bg-white/12 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  return (
    <Room className="rounded-2xl">
      <div className="flex flex-col gap-md p-md pt-36 md:min-h-[400px] md:max-w-[56%] md:p-xl">
        <div className="flex items-center gap-xs">
          <label htmlFor="jd-switcher" className="sr-only">
            Questions for
          </label>
          <div className="relative min-w-0">
            <select
              id="jd-switcher"
              value={selected.jd_id}
              onChange={(e) => onSelect(e.target.value)}
              disabled={!many}
              className={`h-10 w-full max-w-[280px] appearance-none truncate rounded-lg text-label-md! font-semibold text-white outline-none transition-colors focus-visible:outline-2 focus-visible:outline-white disabled:opacity-100 [&>option]:bg-white [&>option]:text-on-surface ${
                many ? "cursor-pointer bg-white/15 pl-3 pr-xl backdrop-blur-md hover:bg-white/25" : "bg-transparent"
              }`}
            >
              {options.map((o) => (
                <option key={o.jd_id} value={o.jd_id}>
                  {o.jd_title}
                </option>
              ))}
            </select>
            {many && (
              <CaretDown
                size={14}
                weight="bold"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/80"
              />
            )}
          </div>
          {many && (
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                aria-label="Previous job description"
                disabled={index <= 0}
                onClick={() => onSelect(options[index - 1].jd_id)}
                className={`${ghost} w-8`}
              >
                <CaretLeft size={14} weight="bold" />
              </button>
              <span className="tabular whitespace-nowrap text-label-sm font-medium text-white/85">
                JD {index + 1} of {options.length}
              </span>
              <button
                type="button"
                aria-label="Next job description"
                disabled={index >= options.length - 1}
                onClick={() => onSelect(options[index + 1].jd_id)}
                className={`${ghost} w-8`}
              >
                <CaretRight size={14} weight="bold" />
              </button>
            </div>
          )}
        </div>

        {confirming ? (
          <div className="my-auto flex max-w-[460px] flex-col gap-md rounded-2xl bg-white p-md sm:p-lg">
            <p className="text-body-md text-on-surface">
              Replace these {selected.total} questions with a new set?{" "}
              <span className="text-on-surface-variant">
                Costs {cost} credit{cost !== 1 ? "s" : ""}.
                {regenerateLosses(selected.practiced, answeredFollowups)}
              </span>
            </p>
            <div className="flex gap-sm">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className={`${BTN_SECONDARY} ${BTN_MD} flex-1 sm:flex-none`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  onRegenerate();
                }}
                className={`${BTN_PRIMARY} ${BTN_MD} flex-1 sm:flex-none`}
              >
                Regenerate · {cost} credits
              </button>
            </div>
          </div>
        ) : regenerating ? (
          <p role="status" className="my-auto text-body-md text-white/85">
            Writing a new set - these questions stay until it&apos;s ready.
          </p>
        ) : (
          <div key={next?.id ?? "done"} className="cl-address my-auto">
            <p className="text-label-md font-medium text-white/75">
              {next
                ? `Up next · ${questionSource(next.source).label}${next.basis ? `: ${next.basis}` : ""}`
                : "All questions practiced"}
            </p>
            <p className="mt-sm text-balance font-display text-[24px] font-semibold leading-[1.18] tracking-[-0.025em] sm:text-[32px]">
              {next ? next.question : "Ready for another round?"}
            </p>
            <div className="mt-md flex items-center gap-md">
              <Segments questions={questions} className="max-w-[180px]" />
              <span className="tabular shrink-0 text-label-sm font-medium text-white/85">
                {selected.practiced} of {selected.total} practiced
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-xs">
          {practiceHref && !confirming && !regenerating && (
            <Link
              href={practiceHref}
              className={`mr-xs inline-flex h-11 items-center justify-center gap-sm whitespace-nowrap rounded-xl bg-white px-md text-label-md font-semibold text-on-primary-fixed transition-colors hover:bg-primary-fixed max-sm:mr-0 max-sm:w-full ${FOCUS_RING}`}
            >
              <Microphone size={18} weight="fill" className="text-primary" />
              {allDone ? "Practice again" : selected.practiced > 0 ? "Continue practice" : "Start practice"}
            </Link>
          )}
          {!confirming && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={regenerating}
              className={`${ghost} px-3 max-sm:flex-1`}
            >
              {regenerating ? (
                <CircleNotch size={16} className="animate-spin motion-reduce:animate-none" />
              ) : (
                <ArrowsClockwise size={16} />
              )}
              {regenerating ? "Regenerating…" : "Regenerate"}
            </button>
          )}
          <Link href={`/jd/${selected.jd_id}`} className={`${ghost} px-3 max-sm:flex-1`}>
            View JD
          </Link>
        </div>
        {resumeChanged && !confirming && !regenerating && (
          <p className="text-label-sm font-normal text-white/80">
            The résumé for this job was edited after these questions were made. Regenerate to match it.
          </p>
        )}
        {error && !regenerating && (
          <p role="alert" className="rounded-lg bg-white px-3 py-sm text-label-sm text-error">
            {error}
          </p>
        )}
      </div>
    </Room>
  );
}
