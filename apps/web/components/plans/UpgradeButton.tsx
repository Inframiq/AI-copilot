"use client";
import { useQuery } from "@tanstack/react-query";
import { Crown } from "@phosphor-icons/react";
import type { Subscription } from "@career-copilot/types";
import { subscriptionQuery, useShellRevealed } from "@/lib/reveal";
import { FOCUS_RING } from "@/lib/focus";
import { openUpgrade, upgradeOffer } from "@/stores/upgrade-store";

/**
 * The top bar's one-click way to Premium: "Upgrade" on Free, "Renew" in the
 * last days of a paid period, nothing otherwise. Opens checkout directly.
 */
export function UpgradeButton() {
  const { data: sub } = useQuery<Subscription>(subscriptionQuery);
  const revealed = useShellRevealed();
  const offer = revealed ? upgradeOffer(sub) : null;
  if (!offer) return null;
  return (
    <button
      type="button"
      onClick={openUpgrade}
      aria-label={offer === "upgrade" ? "Upgrade to Premium" : "Renew Premium"}
      className={`shrink-0 inline-flex items-center gap-xs rounded-full bg-primary px-sm lg:px-md py-xs text-label-sm font-semibold text-on-primary shadow-sm shadow-primary/20 hover:bg-primary-container transition-colors ${FOCUS_RING}`}
    >
      <Crown size={16} weight="fill" />
      {offer === "upgrade" ? "Upgrade" : "Renew"}
    </button>
  );
}
