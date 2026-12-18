"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, Lightning } from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import type { Plan } from "@career-copilot/types";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { INR_ADDED, OFFER_LABEL, USD_ADDED, percentOff } from "@/lib/pricing";
import { usePremiumPrice } from "@/lib/premium-price";

/** A price as it is written: "499", "6.99", "0". */
export function amount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

interface Props {
  currentPlan?: string;
  onChoosePlan: (planId: string) => void;
  variant?: "full" | "compact";
  /** A plan already picked elsewhere ("Get Premium" on the pricing page):
   * its card is marked Selected. */
  selected?: string;
}

/** The plan catalog — shared with the Plans page, which waits for it. */
export const plansQuery = {
  queryKey: ["plans"],
  queryFn: () => apiClient.getPlans(),
  staleTime: 5 * 60_000,
} as const;

export function PlansComparison({ currentPlan, onChoosePlan, variant = "full", selected }: Props) {
  const { data } = useQuery<{ plans: Plan[] }>(plansQuery);
  // Rupees in India, US dollars elsewhere, by location (no toggle).
  const { dollars, ready } = usePremiumPrice();
  const india = !dollars;

  if (!data || !ready) {
    return (
      <div className="grid grid-cols-1 gap-md sm:grid-cols-2 sm:gap-3">
        <div className="h-72 rounded-2xl border border-line bg-surface-container-lowest animate-pulse" />
        <div className="h-72 rounded-2xl border border-line bg-surface-container-lowest animate-pulse" />
      </div>
    );
  }

  const compact = variant === "compact";

  return (
    <div className="flex flex-col gap-md">
    <div className="grid grid-cols-1 gap-md sm:grid-cols-2 sm:gap-3">
      {data.plans.map((plan) => {
        const isCurrent = currentPlan === plan.id;
        const isSelected = selected === plan.id && !isCurrent;
        const isPremium = plan.id === "premium";
        // The credits line is printed above the list already; the catalog
        // also lists it as a feature, which showed it twice on every card.
        // Premium adds its credits to the balance; Free's are a one-time grant.
        const creditsLine = plan.refills
          ? `${plan.credits} credits per month`
          : plan.period
            ? `Adds ${plan.credits} credits for ${plan.period}`
            : `${plan.credits} credits, one-time`;
        const listed = plan.features.filter(
          (f) => !f.trim().toLowerCase().startsWith(`${plan.credits} credits`),
        );
        // A feature ending in ":" heads a section. The compact cards (the
        // onboarding step) show the first section only.
        const isHeading = (f: string) => f.trim().endsWith(":");
        // The struck-through price above Premium's (never charged).
        const now = india ? plan.price_inr : plan.price_usd;
        const was = (india ? plan.was_inr : plan.was_usd) ?? 0;
        const off = was > now ? percentOff(Math.round(was * 100), Math.round(now * 100)) : 0;
        const secondHeading = listed.findIndex((f, i) => i > 0 && isHeading(f));
        const features = compact && secondHeading > 0 ? listed.slice(0, secondHeading) : listed;
        // Premium is renewable from its own card: a fresh allowance now, or
        // the plan back after it ended. Free has nothing to renew.
        const renewable = isCurrent && isPremium;
        const label = renewable
          ? "Renew Premium"
          : isCurrent
          ? "Current plan"
          : isPremium
          ? "Upgrade to Premium"
          : "Continue with Free";

        return (
          <div
            key={plan.id}
            className={`min-w-0 rounded-2xl border p-md sm:p-lg flex flex-col ${
              isPremium
                ? "border-primary bg-surface-container-lowest"
                : "border-line bg-surface-container-lowest"
            } ${isSelected ? "ring-2 ring-primary" : ""}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-sm gap-y-1">
              <h3 className="text-headline-md text-on-surface font-semibold">{plan.name}</h3>
              {isSelected && (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-primary px-sm py-0.5 text-label-sm font-medium text-on-primary">
                  <Check size={12} weight="bold" />
                  Selected
                </span>
              )}
              {isCurrent && (
                <span className="shrink-0 rounded-full bg-primary-fixed px-sm py-0.5 text-label-sm font-medium text-on-primary-fixed-variant">
                  <span className="sm:hidden">Current</span>
                  <span className="hidden sm:inline">Current plan</span>
                </span>
              )}
            </div>

            {plan.tagline && (
              <p className="text-body-sm text-on-surface-variant mt-xs leading-snug">{plan.tagline}</p>
            )}

            {was > now ? (
              <p className="mt-sm flex h-5 items-center gap-sm">
                <s className="text-body-md leading-none tabular-nums text-on-surface-variant decoration-outline decoration-[1.5px]">
                  <span className="sr-only">Was </span>
                  {india ? `₹${amount(was)}` : `$${amount(was)}`}
                </s>
                {off > 0 && (
                  <span className="rounded-full bg-success-container px-sm py-[3px] text-label-sm font-semibold leading-none text-on-success-container">
                    {OFFER_LABEL} · {off}% off
                  </span>
                )}
              </p>
            ) : (
              // Keeps the two prices level when the cards sit side by side.
              <div aria-hidden className="mt-sm hidden h-5 sm:block" />
            )}
            <div className="mt-xs flex flex-wrap items-baseline gap-x-xs">
              <span className="font-display text-headline-xl text-on-surface">
                {plan.price_usd === 0 ? "Free" : india ? `₹${amount(plan.price_inr)}` : `$${amount(plan.price_usd)}`}
              </span>
              {plan.period && (
                <span className="text-body-md text-on-surface-variant">/ {plan.period}</span>
              )}
            </div>
            {plan.price_usd > 0 && (
              <p className="text-body-sm text-on-surface-variant">
                {india ? `INR, ${INR_ADDED}` : `USD, ${USD_ADDED}`}
              </p>
            )}
            <p className="text-body-sm text-on-surface-variant mt-xs flex items-start sm:items-center gap-xs leading-tight">
              <Lightning size={14} weight="fill" className="text-primary shrink-0" />
              {creditsLine}
            </p>

            <ul className="mt-sm sm:mt-md flex flex-col gap-xs sm:gap-sm flex-1">
              {features.map((f, i) =>
                isHeading(f) ? (
                  // A section heading ("Everything in Free, plus:", "Credits cover up to:").
                  <li key={f} className={`text-body-sm text-on-surface font-semibold leading-snug ${i > 0 ? "mt-xs sm:mt-sm" : ""}`}>
                    {f}
                  </li>
                ) : (
                  <li key={f} className="flex items-start gap-xs sm:gap-sm text-body-sm text-on-surface leading-snug">
                    <Check size={14} weight="bold" className="text-success-accent shrink-0 mt-[2px]" />
                    {f}
                  </li>
                ),
              )}
            </ul>

            <button
              onClick={() => (renewable || !isCurrent) && onChoosePlan(plan.id)}
              disabled={isCurrent && !renewable}
              className={`mt-md sm:mt-lg ${BTN_MD} max-sm:whitespace-normal max-sm:px-sm ${
                isCurrent && !renewable
                  ? "flex cursor-default items-center justify-center rounded-lg bg-surface-container font-semibold text-on-surface-variant"
                  : isPremium ? BTN_PRIMARY : BTN_SECONDARY
              }`}
            >
              {label}
            </button>
          </div>
        );
      })}
    </div>
    </div>
  );
}
