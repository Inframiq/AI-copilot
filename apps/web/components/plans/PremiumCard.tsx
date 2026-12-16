"use client";
import { useQuery } from "@tanstack/react-query";
import { Crown } from "@phosphor-icons/react";
import type { Subscription } from "@career-copilot/types";
import { subscriptionQuery, useShellRevealed } from "@/lib/reveal";
import { BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";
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
      className={`${PANEL} flex items-center justify-between gap-sm sm:gap-md px-md py-3 sm:px-lg`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="hidden sm:grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-fixed" aria-hidden>
          <Crown size={18} weight="fill" className="text-primary" />
        </span>
        <div className="min-w-0">
          <p className="text-label-md font-semibold text-on-surface">
            {offer === "upgrade" ? "Get Premium" : ends ? `Premium ends on ${ends}` : "Premium is ending"}
          </p>
          <p className="text-caption font-normal sm:text-label-sm sm:font-normal text-on-surface-variant">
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
        className={`${BTN_SECONDARY} ${BTN_SM} sm:h-9`}
      >
        <Crown size={16} weight="fill" className="text-primary sm:hidden" />
        <span>
          {offer === "upgrade" ? "Upgrade" : "Renew"}
          <span className="hidden sm:inline">{offer === "upgrade" ? " now" : " Premium"}</span>
        </span>
      </button>
    </section>
  );
}
