"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretDown, CheckCircle, CircleNotch } from "@phosphor-icons/react";
import type { PrepQuestionOut, Subscription } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { PRICING } from "@/lib/pricing";
import { useFollowupAnswers, writeFollowupAnswer } from "@/stores/followup-answers-store";
import { topicOf } from "@/lib/interview";
import { TOPIC_ART } from "./Interviewer";
import { Sheet } from "@/components/ui/Sheet";
import { BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";

/** Where a question came from: the small label above or beside it, in the
 * Interview Center, on this card and in "Make interview questions?". */
export function questionSource(source: string): { label: string; tone: string } {
  if (source === "overlap") return { label: "From your résumé", tone: "text-primary" };
  if (source === "gap") return { label: "Bridging a gap", tone: "text-tertiary" };
  if (source === "standard") return { label: "Standard", tone: "text-on-surface-variant" };
  return { label: "From the job", tone: "text-secondary" };
}

/** Older sets' answer guide is "what a strong answer covers", then (from the
 * generator) "Likely follow-up: …" — shown as two parts. */
function splitGuide(text: string): { covers: string; followUp: string | null } {
  const i = text.search(/likely follow-up:/i);
  if (i === -1) return { covers: text.trim(), followUp: null };
  return {
    covers: text.slice(0, i).trim(),
    followUp: text.slice(i).replace(/^likely follow-up:\s*/i, "").trim() || null,
  };
}

/** How to answer, as "Label: text" lines; the label is set in bold. */
export function AnswerLines({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <ul className="flex flex-col gap-sm">
      {lines.map((line, i) => {
        const m = line.match(/^([^:]{1,32}):\s+(.+)$/);
        return (
          <li key={i} className="text-body-md text-on-surface">
            {m ? (
              <>
                <span className="font-semibold">{m[1]}:</span> {m[2]}
              </>
            ) : (
              line
            )}
          </li>
        );
      })}
    </ul>
  );
}

const BLANK = /(\[[^[\]]+\])/;

/**
 * A follow-up's answer, as the candidate would say it. What the résumé does
 * not give is a [blank] in the text, marked so that nobody reads one out.
 * Answers written before 18 December 2026 are coaching, in labelled lines.
 */
export function SpokenAnswer({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1 && lines.every((l) => /^[^:]{1,32}:\s/.test(l))) return <AnswerLines text={text} />;
  return (
    <div className="flex flex-col gap-sm">
      {lines.map((line, i) => (
        <p key={i} className="text-body-md text-on-surface">
          {line.split(BLANK).map((part, k) =>
            BLANK.test(part) ? (
              <mark key={k} className="rounded-sm bg-tertiary-fixed px-1 text-on-tertiary-fixed">{part}</mark>
            ) : (
              part
            ),
          )}
        </p>
      ))}
      {BLANK.test(text) && (
        <p className="text-label-sm text-on-surface-variant">Fill in the highlighted parts: the résumé does not say.</p>
      )}
    </div>
  );
}

// Set once the cost notice has been accepted, so it shows only the first time.
const COST_SEEN_KEY = "kripax-followup-cost-seen";

function costSeen(): boolean {
  try {
    return localStorage.getItem(COST_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markCostSeen() {
  try {
    localStorage.setItem(COST_SEEN_KEY, "1");
  } catch {
    // Private mode or blocked storage: the notice shows again next time.
  }
}

/**
 * One question to answer out loud. The question stays on screen; a short
 * guide to answering it opens beneath on request, followed by the
 * interviewer's next question. A follow-up gets the answer itself, in words
 * to say (the user, 2026-12-18): written, and charged, only when asked for,
 * and it adds the follow-up after it.
 */
export function QuestionCard({
  question,
  practiced,
  position,
}: {
  question: PrepQuestionOut;
  practiced: boolean;
  /** "Question 2 of 8". */
  position: string;
}) {
  const queryClient = useQueryClient();
  const art = TOPIC_ART[topicOf(question.topic)];
  const { writing, errors } = useFollowupAnswers();
  const chain = question.followups ?? [];
  // Being written from here, or (the server says) from before a refresh.
  const busy = chain.find((f) => !f.answer && (writing[f.id] || f.writing))?.id ?? null;
  // Come back to while its follow-up is written, the answer is open on it.
  const [open, setOpen] = useState(busy !== null);
  const [confirming, setConfirming] = useState<string | null>(null);

  // Only for the price shown — the server charges what it charges.
  const { data: subscription } = useQuery<Subscription>({
    queryKey: ["subscription"],
    queryFn: () => apiClient.getSubscription(),
  });
  const cost = subscription?.costs?.followup_answer ?? PRICING.costs.followupAnswer;

  const likely = (question.likely_answer ?? "").trim();
  const { covers, followUp: legacyFollowUp } = splitGuide(question.answer_framework ?? "");
  const hasGuide = likely.length > 0 || covers.length > 0 || chain.length > 0 || legacyFollowUp !== null;

  function answer(followupId: string) {
    setConfirming(null);
    void writeFollowupAnswer(queryClient, question, followupId);
  }

  function requestAnswer(followupId: string) {
    if (costSeen()) answer(followupId);
    else setConfirming(followupId);
  }

  return (
    <article className={`${PANEL} overflow-hidden`}>
      <div style={art.tone} className="relative isolate overflow-hidden bg-(--ground) text-on-primary-fixed">
        <div className="flex flex-col gap-sm p-md md:min-h-[248px] md:max-w-[64%] md:justify-center md:p-xl">
          <p className="tabular flex flex-wrap items-center gap-x-md gap-y-xs text-label-md font-medium text-on-primary-fixed/75">
            {position}
            {practiced && (
              <span className="inline-flex items-center gap-xs font-semibold text-on-primary-fixed">
                <CheckCircle size={16} weight="fill" /> Practiced
              </span>
            )}
          </p>
          <p className="cl-address text-balance font-display text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] sm:text-[30px]">
            {question.question}
          </p>
          {/* On phones the drawing sits beside this line, under the question. */}
          <p className="text-label-md font-medium text-on-primary-fixed/75 max-md:min-h-[88px] max-md:max-w-[58%]">
            {questionSource(question.source).label}
            {question.basis && `: ${question.basis}`}
          </p>
        </div>
        <span className="pointer-events-none absolute -bottom-2 right-1 -z-10 w-[128px] md:right-lg md:w-[30%] md:max-w-[290px]">
          {art.scene}
        </span>
      </div>
      {(hasGuide || question.interviewer_intent?.trim()) && (
      <div className="p-md sm:p-xl">
      <div className="flex max-w-[820px] flex-col gap-md">
      {/* Shown before the answer: knowing what is being tested is part of
          answering well. Older sets have none. */}
      {question.interviewer_intent?.trim() && (
        <p className="text-body-md">
          <span className="font-semibold text-on-surface">What they&apos;re testing:</span>{" "}
          <span className="text-on-surface-variant">{question.interviewer_intent.trim()}</span>
        </p>
      )}

      {hasGuide && (
        <div className="border-t border-line pt-sm first:border-0 first:pt-0">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={`${BTN_QUIET} ${BTN_SM} -ml-3 text-label-md`}
          >
            <CaretDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
            {likely
              ? open ? "Hide how to answer" : "How to answer"
              : open ? "Hide the answer guide" : "What a strong answer covers"}
          </button>
          {open && (
            <div className="mt-sm flex flex-col gap-md">
              {likely ? (
                <AnswerLines text={likely} />
              ) : (
                covers && <p className="text-body-md text-on-surface">{covers}</p>
              )}

              {chain.length > 0 ? (
                <ol className="flex flex-col gap-md" aria-label="Follow-up questions">
                  {chain.map((f) => (
                    <li key={f.id} className="border-l-2 border-outline-variant pl-md flex flex-col gap-xs">
                      <p className="text-label-sm text-on-surface-variant">
                        Follow-up {f.position}
                      </p>
                      <p className="text-body-md text-on-surface font-medium">{f.question}</p>
                      {f.answer ? (
                        <div className="pt-xs">
                          <SpokenAnswer text={f.answer} />
                        </div>
                      ) : busy === f.id ? (
                        <p role="status" className="inline-flex items-center gap-xs text-body-sm text-on-surface-variant">
                          <CircleNotch size={14} className="animate-spin motion-reduce:animate-none text-primary" />
                          Writing the answer…
                        </p>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => requestAnswer(f.id)}
                            disabled={busy !== null}
                            className={`${BTN_SECONDARY} ${BTN_SM} mt-xs self-start`}
                          >
                            {errors[f.id] ? "Try again" : "Write a likely answer"} · {cost} credits
                          </button>
                          {errors[f.id] && <p role="alert" className="text-caption text-error">{errors[f.id]}</p>}
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                legacyFollowUp && (
                  <p className="text-body-sm text-on-surface-variant">
                    <span className="font-semibold text-on-surface">Likely follow-up: </span>
                    {legacyFollowUp}
                  </p>
                )
              )}
            </div>
          )}
        </div>
      )}

      {confirming && (
        <FollowupCostDialog
          cost={cost}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            markCostSeen();
            answer(confirming);
          }}
        />
      )}
      </div>
      </div>
      )}
    </article>
  );
}

/** Shown the first time a follow-up answer is asked for: what it costs. */
function FollowupCostDialog({
  cost, onCancel, onConfirm,
}: { cost: number; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Sheet labelledBy="followup-cost-title" describedBy="followup-cost-help" onClose={onCancel}>
      <div className="px-md sm:px-lg pt-md sm:pt-lg pb-md sm:pb-lg flex flex-col gap-md">
        <div className="pr-xl">
          <p className="text-label-caps text-primary">Follow-up answer</p>
          <h2 id="followup-cost-title" className="mt-sm text-headline-md text-on-surface">
            Follow-up answers use credits
          </h2>
          <p id="followup-cost-help" className="mt-xs text-body-sm text-on-surface-variant">
            An answer to say in your own voice, from your résumé and this job, with the next follow-up an
            interviewer is likely to ask.
            Asked only this once.
          </p>
        </div>
        <div className="flex items-center justify-between gap-md border-y border-line py-sm">
          <span className="text-body-sm text-on-surface">Each answer</span>
          <span className="text-label-md text-on-surface tabular-nums">{cost} credits</span>
        </div>
        <div className="flex gap-sm">
          <button
            type="button"
            onClick={onCancel}
            className={`${BTN_SECONDARY} ${BTN_MD} flex-1`}
          >
            Cancel
          </button>
          <button
            type="button"
            data-autofocus
            onClick={onConfirm}
            className={`${BTN_PRIMARY} ${BTN_MD} flex-[1.4]`}
          >
            Write answer · {cost} credits
          </button>
        </div>
      </div>
    </Sheet>
  );
}
