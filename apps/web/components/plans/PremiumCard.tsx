"use client";
import { useQuery } from "@tanstack/react-query";
import { Crown } from "@phosphor-icons/react";
import type { Subscription } from "@career-copilot/types";
import { subscriptionQuery, useShellRevealed } from "@/lib/reveal";
import { BTN_PRIMARY, BTN_SM } from "@/components/ui/controls";
import { formatDate } from "@/lib/format-date";
import { INR_PRICE, PRICING } from "@/lib/pricing";
import { openUpgrade, upgradeOffer } from "@/stores/upgrade-store";

/**
 * Premium in one click from the Dashboard (the user, 2026-12-11): on Free,
 * what Premium gives and its price; in the last days of a paid period, when
 * it ends. The button opens checkout directly. Nothing while Premium has a
 * while to run. Text left, a warm crown tile right.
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
      className="flex items-start justify-between gap-md rounded-2xl border border-line bg-surface-container-lowest p-3 sm:p-lg"
    >
      <div className="flex min-w-0 flex-col items-start">
        <p className="text-label-md font-semibold text-on-surface">
          {offer === "upgrade" ? "Get Premium" : ends ? `Premium ends on ${ends}` : "Premium is ending"}
        </p>
        <p className="mt-1 text-label-sm font-normal text-on-surface-variant">
          {offer === "upgrade" ? (
            <>
              {PRICING.premiumCredits} credits for {PRICING.premiumDays} days.{" "}
              <span className="whitespace-nowrap">{INR_PRICE} + GST and fees</span>, no automatic renewal.
            </>
          ) : (
            `Renew to add ${PRICING.premiumCredits} credits and ${PRICING.premiumDays} more days. Credits left are kept.`
          )}
        </p>
        <button type="button" onClick={openUpgrade} className={`${BTN_PRIMARY} ${BTN_SM} mt-3`}>
          {offer === "upgrade" ? "Upgrade now" : "Renew Premium"}
        </button>
      </div>
      <span
        aria-hidden
        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-tertiary-container text-on-tertiary-container"
      >
        <Crown size={24} />
      </span>
    </section>
  );
}
