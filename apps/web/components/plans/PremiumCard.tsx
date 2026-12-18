"use client";
import { useQuery } from "@tanstack/react-query";
import { Crown } from "@phosphor-icons/react";
import type { Subscription } from "@career-copilot/types";
import { subscriptionQuery, useShellRevealed } from "@/lib/reveal";
import { BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { formatDate } from "@/lib/format-date";
import { PRICING } from "@/lib/pricing";
import { PremiumPriceTag } from "@/components/plans/PremiumPriceTag";
import { openUpgrade, upgradeOffer } from "@/stores/upgrade-store";

/**
 * Premium in one click from the Dashboard (the user, 2026-12-11): on Free,
 * what Premium gives and its price; in the last days of a paid period, when
 * it ends. The button opens checkout directly. Nothing while Premium has a
 * while to run. Warm paper and a quiet
 * button: a membership on offer, not an advert.
 */
export function PremiumCard() {
  const { data: sub } = useQuery<Subscription>(subscriptionQuery);
  const revealed = useShellRevealed();
  const offer = revealed ? upgradeOffer(sub) : null;
  if (!offer || !sub) return null;
  const ends = sub.current_period_end ? formatDate(sub.current_period_end) : null;

  return (
    <section
      aria-label={offer === "upgrade" ? "Get Premium" : "Renew Premium"}
      className="flex flex-col gap-3 rounded-2xl border border-tertiary-fixed-dim/60 bg-tertiary-container/45 p-3 sm:p-lg"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-tertiary-fixed-dim/60 bg-surface-container-lowest text-tertiary shadow-sm"
        >
          <Crown size={22} weight="duotone" />
        </span>
        <div className="min-w-0">
          <p className="text-label-md font-semibold text-on-surface">
            {offer === "upgrade" ? "Get Premium" : ends ? `Premium ends on ${ends}` : "Premium is ending"}
          </p>
          <p className="mt-0.5 text-label-sm font-normal text-on-surface-variant">
            {offer === "upgrade"
              ? `${PRICING.premiumCredits} credits for ${PRICING.premiumDays} days.`
              : `Renew to add ${PRICING.premiumCredits} credits and ${PRICING.premiumDays} more days. Credits left are kept.`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-md gap-y-sm">
        {offer === "upgrade" && (
          <p className="text-caption font-normal text-on-surface-variant">
            <PremiumPriceTag priceClassName="text-label-md font-semibold text-on-surface" />, <br />
            no automatic renewal.
          </p>
        )}
        <button type="button" onClick={openUpgrade} className={`${BTN_SECONDARY} ${BTN_SM}`}>
          {offer === "upgrade" ? "Upgrade now" : "Renew Premium"}
        </button>
      </div>
    </section>
  );
}
