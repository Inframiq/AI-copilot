"use client";
import type { Subscription } from "@career-copilot/types";
import { PANEL } from "@/components/ui/controls";
import { toneStyle } from "@/components/ui/EmptyStage";
import { QuestionCardsScene } from "@/components/ui/empty-scenes";
import { PremiumOffer } from "@/components/plans/PremiumOffer";

export const PREP_LOCKED_TITLE = "Interview prep is part of Premium";

/** Why interview prep is closed and what opens it. While a payment dispute
 * is open there is nothing to buy: Premium is paused, not over. */
export function PrepLockedOffer({ subscription, onNavigate }: { subscription?: Subscription; onNavigate?: () => void }) {
  if (subscription?.status === "paused") {
    return (
      <p className="text-body-sm text-on-surface">
        Paid features are paused while a payment dispute on this account is open.
      </p>
    );
  }
  return <PremiumOffer subscription={subscription} onNavigate={onNavigate} />;
}

/** The Interview Center without Premium. */
export function PrepLocked({ subscription }: { subscription?: Subscription }) {
  return (
    <section aria-labelledby="prep-locked-title" className={`${PANEL} p-md sm:p-lg`}>
      <div aria-hidden style={toneStyle("amber")} className="relative h-44 overflow-hidden rounded-xl bg-(--ground) sm:h-60">
        <QuestionCardsScene />
      </div>
      <div className="mt-lg grid grid-cols-1 gap-lg lg:grid-cols-2 lg:gap-xl">
        <div>
          <h2 id="prep-locked-title" className="text-headline-md text-on-surface">{PREP_LOCKED_TITLE}</h2>
          <ul className="mt-sm flex list-disc flex-col gap-xs pl-md text-body-sm text-on-surface-variant">
            <li>The questions most likely to come up, for each job and résumé</li>
            <li>How to answer each one, and the follow-up to expect</li>
            <li>Technical, behavioral and HR rounds, with practice progress</li>
          </ul>
          <p className="mt-md text-body-sm text-on-surface-variant">
            Questions already made are kept and open again with Premium.
          </p>
        </div>
        <PrepLockedOffer subscription={subscription} />
      </div>
    </section>
  );
}
