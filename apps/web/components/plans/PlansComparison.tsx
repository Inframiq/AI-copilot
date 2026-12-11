"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Lightning } from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import type { Plan } from "@career-copilot/types";
import { RegionToggle, type PriceRegion } from "@/components/plans/RegionToggle";
import { INR_ADDED, USD_ADDED } from "@/lib/pricing";

/** A price as it is written: "499", "5.15", "0". */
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
  const [region, setRegion] = useState<PriceRegion>("india");
  const india = region === "india";

  if (!data) {
    return (
      <div className="grid grid-cols-2 gap-gutter">
        <div className="h-72 rounded-2xl border border-outline-variant/20 bg-surface-container-lowest animate-pulse" />
        <div className="h-72 rounded-2xl border border-outline-variant/20 bg-surface-container-lowest animate-pulse" />
      </div>
    );
  }

  const compact = variant === "compact";

  return (
    <div className="flex flex-col gap-md">
    <RegionToggle value={region} onChange={setRegion} />
    <div className="grid grid-cols-2 gap-gutter">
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
                ? "border-primary/40 bg-primary/[0.03] shadow-lg shadow-primary/5"
                : "border-outline-variant/20 bg-surface-container-lowest"
            } ${isSelected ? "ring-2 ring-primary" : ""}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-sm gap-y-1">
              <h3 className="text-headline-md text-on-surface font-semibold">{plan.name}</h3>
              {isSelected && (
                <span className="shrink-0 inline-flex items-center gap-1 text-caption font-semibold px-sm py-[2px] rounded-full bg-primary text-on-primary">
                  <Check size={12} weight="bold" />
                  Selected
                </span>
              )}
              {isCurrent && (
                <span className="shrink-0 text-caption font-semibold px-sm py-[2px] pill rounded-full bg-secondary-container text-on-secondary-container">
                  <span className="sm:hidden">Current</span>
                  <span className="hidden sm:inline">Current plan</span>
                </span>
              )}
            </div>

            {plan.tagline && (
              <p className="text-body-sm text-on-surface-variant mt-xs leading-snug">{plan.tagline}</p>
            )}

            <div className="mt-xs sm:mt-sm flex flex-wrap items-baseline gap-x-xs">
              <span className="text-headline-xl text-on-surface font-bold">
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
              className={`mt-md sm:mt-lg py-sm sm:py-md rounded-xl text-label-md font-semibold transition-colors ${
                isCurrent && !renewable
                  ? "bg-surface-container text-on-surface-variant cursor-default"
                  : isPremium
                  ? "bg-primary text-on-primary hover:opacity-90"
                  : "border border-outline-variant/40 text-on-surface hover:bg-surface-container-high/50"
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
