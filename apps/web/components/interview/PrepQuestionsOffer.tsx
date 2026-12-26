"use client";
import { useEffect } from "react";
import { ArrowClockwise, CircleNotch } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JDDetails } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { Sheet } from "@/components/ui/Sheet";
import { PremiumOffer } from "@/components/plans/PremiumOffer";
import { PREP_LOCKED_TITLE, PrepLockedOffer } from "@/components/interview/PrepLocked";
import { usePrepAccess } from "@/lib/prep-access";
import { PRICING } from "@/lib/pricing";
import {
  clearPrepQuestionsOffer,
  startPrepQuestions,
  usePrepQuestionsStore,
} from "@/stores/prep-questions-store";

/**
 * Asks, after Save to JD or Export, whether to make the job's interview
 * questions. A set costs credits, and saving or exporting used to make one
 * unasked for every job. Anything but yes — Not now, the X, Escape, a click
 * outside — means no; the job's page can still make them later.
 *
 * Not shown when the run this résumé came from already has a set: asking
 * again would return that set free and change nothing.
 *
 * `here`: the page opens it only from its own buttons, so one left open on
 * another page doesn't come up, and leaving this one closes it. The Studio
 * opens it across the move to the saved copy, so there it has to last.
 */
export function PrepQuestionsOffer({ here = false }: { here?: boolean }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!here) return;
    clearPrepQuestionsOffer();
    return clearPrepQuestionsOffer;
  }, [here]);
  const offer = usePrepQuestionsStore((s) => s.offer);
  const { data: details, isError, isFetching, refetch } = useQuery<JDDetails>({
    queryKey: ["jdDetails", offer?.jdId],
    queryFn: () => apiClient.getJdDetails(offer!.jdId),
    enabled: !!offer,
  });
  const { locked, subscription, query: subscriptionState } = usePrepAccess();

  // A job has one set. The server returns the existing one free when it was
  // written from this saved résumé, or hangs off this very run; otherwise a
  // new set replaces it.
  const run = offer?.sessionId ?? details?.session_id ?? null;
  const existing = details?.questions_total ?? 0;
  const hasSet =
    !!details && existing > 0 && (details.questions_match_resume === true || details.questions_session_id === run);
  const replaces = !!details && existing > 0 && !hasSet;
  const practiced = details?.questions_practiced ?? 0;

  const asked = !!offer?.asked;
  const unknown = !details && isError;
  useEffect(() => {
    if (!offer) return;
    if (hasSet) {
      clearPrepQuestionsOffer();
      // Asked for from a list that doesn't show it yet (made in another tab).
      if (asked) void queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
    } else if ((unknown || locked) && !asked) {
      // Not to come up by itself later; and without Premium a save isn't
      // followed by something to buy.
      clearPrepQuestionsOffer();
    }
  }, [offer, hasSet, asked, unknown, locked, queryClient]);

  // After a save it waits for something to ask; a press is answered at once,
  // where it used to do nothing visible until (or unless) the job loaded.
  if (!offer) return null;
  if (locked && asked) {
    return (
      <Sheet labelledBy="prep-offer-title" onClose={clearPrepQuestionsOffer}>
        <div className="flex flex-col gap-md px-md pb-md pt-md sm:px-lg sm:pb-lg sm:pt-lg">
          <h2 id="prep-offer-title" className="pr-xl text-headline-md text-on-surface">{PREP_LOCKED_TITLE}</h2>
          <Kinds />
          <PrepLockedOffer subscription={subscription} onNavigate={clearPrepQuestionsOffer} />
          <button type="button" onClick={clearPrepQuestionsOffer} className={`${BTN_QUIET} ${BTN_SM} self-center`}>
            Not now
          </button>
        </div>
      </Sheet>
    );
  }
  if (hasSet || (!asked && (!details || locked || subscriptionState.isPending))) return null;

  // Only for what is shown — the server charges what it charges.
  const cost = subscription?.costs?.prep_questions ?? PRICING.costs.prepQuestions;
  const balance = subscription?.credits_remaining ?? null;
  const short = balance !== null && balance < cost;

  function accept() {
    if (!offer) return;
    clearPrepQuestionsOffer();
    void startPrepQuestions(queryClient, offer.jdId, {
      sessionId: offer.sessionId,
      title: offer.title,
    });
  }

  return (
    <Sheet labelledBy="prep-offer-title" describedBy="prep-offer-help" onClose={clearPrepQuestionsOffer}>
      <div className="px-md sm:px-lg pt-md sm:pt-lg pb-md sm:pb-lg flex flex-col gap-md">
        <div className="pr-xl">
          <p className="text-label-caps text-primary">Interview prep</p>
          <h2 id="prep-offer-title" className="mt-sm text-headline-md text-on-surface">
            Make interview questions?
          </h2>
          <p id="prep-offer-help" className="mt-xs text-body-sm text-on-surface-variant">
            {offer.title ? <>For <span className="text-on-surface font-medium">{offer.title}</span>, b</> : "B"}uilt
            from the résumé you saved for it. They can also be made later from the job&apos;s page.
          </p>
        </div>

        {/* What the set is: the three kinds the Interview Center labels. */}
        <Kinds />

        {replaces && (
          <p className="rounded-xl border border-tertiary/30 bg-tertiary-fixed/40 px-md py-sm text-body-sm text-on-surface">
            Replaces this job&apos;s current {existing} question{existing !== 1 ? "s" : ""}, made from an earlier
            résumé{practiced > 0 ? ` (${practiced} practiced)` : ""}; their practice progress and written follow-up
            answers are lost.
          </p>
        )}

        {unknown && !isFetching && (
          <p role="alert" className="text-body-sm text-error">
            Couldn&apos;t reach the server to check this job. Nothing was charged.
          </p>
        )}

        {/* The cost, and what it leaves. */}
        <div className="flex items-center justify-between gap-md border-y border-line py-sm">
          <span className="text-body-sm text-on-surface">Costs</span>
          <span className="text-right tabular-nums">
            <span className="block text-label-md text-on-surface">{cost} credits</span>
            {balance !== null && (
              <span className={`block text-caption ${short ? "text-error" : "text-on-surface-variant"}`}>
                {short ? `You have ${balance} · ${cost - balance} short` : `${balance} → ${balance - cost} left after`}
              </span>
            )}
          </span>
        </div>

        {short ? (
          <>
            <PremiumOffer subscription={subscription} onNavigate={clearPrepQuestionsOffer} />
            <button
              type="button"
              onClick={clearPrepQuestionsOffer}
              className={`${BTN_QUIET} ${BTN_SM} self-center`}
            >
              Not now
            </button>
          </>
        ) : (
          <div className="flex gap-sm">
            <button
              type="button"
              onClick={clearPrepQuestionsOffer}
              className={`${BTN_SECONDARY} ${BTN_MD} flex-1`}
            >
              Not now
            </button>
            {unknown && !isFetching ? (
              <button type="button" onClick={() => void refetch()} className={`${BTN_PRIMARY} ${BTN_MD} flex-[1.4]`}>
                <ArrowClockwise size={16} /> Check again
              </button>
            ) : (
              <button
                type="button"
                onClick={accept}
                data-autofocus
                disabled={!details}
                className={`${BTN_PRIMARY} ${BTN_MD} flex-[1.4]`}
              >
                {!details && <CircleNotch size={16} className="animate-spin motion-reduce:animate-none" />}
                Make questions · {cost} credits
              </button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Kinds() {
  return (
    <ul className="rounded-xl bg-surface-container-low p-sm sm:p-md flex flex-col gap-sm" aria-label="What the set covers">
      {KINDS.map((k) => (
        <li key={k.label} className="flex items-baseline gap-sm">
          <span className={`h-2 w-2 shrink-0 rounded-full ${k.dot}`} aria-hidden />
          <span className="min-w-0 text-body-sm">
            <span className="text-on-surface font-medium">{k.label}</span>
            <span className="text-on-surface-variant"> - {k.detail}</span>
          </span>
        </li>
      ))}
      <li className="pt-xs border-t border-line text-caption text-on-surface-variant">
        Up to 15 questions, each with how to answer it and the interviewer&apos;s follow-up.
      </li>
    </ul>
  );
}

// The three kinds of question in a set — the same labels and colours the
// Interview Center puts above each question.
const KINDS = [
  { label: "From your résumé", detail: "deep dives on your projects and numbers", dot: "bg-primary" },
  { label: "From the job", detail: "scenarios this role handles day to day", dot: "bg-secondary" },
  { label: "Bridging a gap", detail: "what the job wants that your résumé doesn't show yet", dot: "bg-tertiary" },
];
