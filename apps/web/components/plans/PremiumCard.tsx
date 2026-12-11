"use client";
import { useQuery } from "@tanstack/react-query";
import { Crown } from "@phosphor-icons/react";
import type { Subscription } from "@career-copilot/types";
import { subscriptionQuery, useShellRevealed } from "@/lib/reveal";
import { FOCUS_RING } from "@/lib/focus";
import { formatDate } from "@/lib/format-date";
import { INR_PRICE, PRICING } from "@/lib/pricing";
import { openUpgrade, upgradeOffer } from "@/stores/upgrade-store";

/**
 * Premium in one click from the Dashboard (the user, 2026-12-11): on Free,
 * what Premium gives and its price; in the last days of a paid period, when
 * it ends. The button opens checkout directly. Nothing while Premium has a
 * while to run. Side by side at every width, text left, button right.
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
      className="flex items-center justify-between gap-sm sm:gap-md rounded-2xl border border-primary/25 bg-primary-fixed/40 px-md py-sm sm:px-lg sm:py-md"
    >
      <div className="flex items-start gap-sm min-w-0">
        <span className="hidden sm:grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10" aria-hidden>
          <Crown size={20} weight="fill" className="text-primary" />
        </span>
        <div className="min-w-0">
          <p className="text-label-md sm:text-body-md font-semibold text-on-surface">
            {offer === "upgrade" ? "Get Premium" : ends ? `Premium ends on ${ends}` : "Premium is ending"}
          </p>
          <p className="text-caption sm:text-body-sm text-on-surface-variant">
            {offer === "upgrade" ? (
              <>
                {PRICING.premiumCredits} credits for {PRICING.premiumDays} days.{" "}
                <span className="whitespace-nowrap">{INR_PRICE} + GST and fees</span>, no automatic renewal.
              </>
            ) : (
              `Renew to add ${PRICING.premiumCredits} credits and ${PRICING.premiumDays} more days. Credits left are kept.`
            )}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={openUpgrade}
        className={`shrink-0 inline-flex items-center gap-xs rounded-lg bg-primary px-sm sm:px-lg py-xs sm:py-sm text-label-md font-semibold text-on-primary hover:bg-primary-container transition-colors ${FOCUS_RING}`}
      >
        <Crown size={16} weight="fill" className="sm:hidden" />
        {offer === "upgrade" ? "Upgrade" : "Renew"}
        <span className="hidden sm:inline">{offer === "upgrade" ? " now" : " Premium"}</span>
      </button>
    </section>
  );
}
