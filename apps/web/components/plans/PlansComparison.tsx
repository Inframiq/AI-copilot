"use client";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck, CalendarX, Check, CheckCircle, Crown, EnvelopeSimple, Gauge, Headset, Lightning, ListChecks,
  MagicWand, MagnifyingGlass, PenNib, Plant, type Icon,
} from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import type { Plan } from "@career-copilot/types";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { INR_ADDED, OFFER_LABEL, USD_ADDED, percentOff } from "@/lib/pricing";
import { usePremiumPrice } from "@/lib/premium-price";
import { PremiumScene } from "@/components/plans/PremiumScene";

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
        // A feature ending in ":" heads a section: the first section is what
        // the plan gives, the second ("Credits cover up to:") what its
        // credits buy, drawn as tiles. The compact cards (the onboarding
        // step) show the first section only.
        const sections = splitSections(listed);
        const [gives, ...rest] = sections;
        const covers = compact ? null : rest.find((sec) => sec.items.every((f) => COVER.test(f))) ?? null;
        const others = compact ? [] : rest.filter((sec) => sec !== covers);
        // The struck-through price above Premium's (never charged).
        const now = india ? plan.price_inr : plan.price_usd;
        const was = (india ? plan.was_inr : plan.was_usd) ?? 0;
        const off = was > now ? percentOff(Math.round(was * 100), Math.round(now * 100)) : 0;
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
        // Premium is the one bold card on the page (navy, with its picture);
        // Free stays calm white.
        const dark = isPremium;
        const soft = dark ? "text-white/75" : "text-on-surface-variant";

        return (
          <article
            key={plan.id}
            aria-labelledby={`plan-${plan.id}`}
            className={`relative min-w-0 overflow-hidden rounded-2xl p-md sm:p-lg flex flex-col ${
              dark ? "pr-stage text-white shadow-lg max-sm:order-first" : "border border-line bg-surface-container-lowest"
            } ${isSelected ? "ring-2 ring-primary ring-offset-2" : ""}`}
          >
            <div className="flex items-start gap-sm sm:min-h-[88px]">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-sm gap-y-1">
                  <span
                    aria-hidden
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                      dark ? "bg-white/12 text-[#ffc145]" : "bg-primary-fixed text-primary"
                    }`}
                  >
                    {dark ? <Crown size={20} weight="fill" /> : <Plant size={20} weight="duotone" />}
                  </span>
                  <h3 id={`plan-${plan.id}`} className={`text-headline-md font-semibold ${dark ? "text-white" : "text-on-surface"}`}>
                    {plan.name}
                  </h3>
                  {isSelected && (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-primary px-sm py-0.5 text-label-sm font-medium text-on-primary">
                      <Check size={12} weight="bold" />
                      Selected
                    </span>
                  )}
                  {isCurrent && (
                    <span
                      className={`shrink-0 rounded-full px-sm py-0.5 text-label-sm font-medium ${
                        dark ? "bg-white/15 text-white" : "bg-primary-fixed text-on-primary-fixed-variant"
                      }`}
                    >
                      <span className="sm:hidden">Current</span>
                      <span className="hidden sm:inline">Current plan</span>
                    </span>
                  )}
                </div>
                {plan.tagline && <p className={`mt-sm text-body-sm leading-snug ${soft}`}>{plan.tagline}</p>}
              </div>
              {dark && <PremiumScene className="-mr-2 -mt-1 w-[104px] shrink-0 sm:w-[118px]" />}
            </div>

            {was > now ? (
              <p className="mt-sm flex flex-wrap items-center gap-x-sm gap-y-1">
                <s className={`text-body-md leading-none tabular-nums ${dark ? "text-white/55 decoration-white/55" : "text-on-surface-variant decoration-outline"} decoration-[1.5px]`}>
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
              <span className={`font-display text-headline-xl ${dark ? "text-white" : "text-on-surface"}`}>
                {plan.price_usd === 0 ? "Free" : india ? `₹${amount(plan.price_inr)}` : `$${amount(plan.price_usd)}`}
              </span>
              {plan.period && <span className={`text-body-md ${soft}`}>/ {plan.period}</span>}
            </div>
            {plan.price_usd > 0 && (
              <p className={`mt-1 text-caption ${soft}`}>{india ? `INR, ${INR_ADDED}` : `USD, ${USD_ADDED}`}</p>
            )}

            <p
              className={`mt-md inline-flex w-fit items-center gap-xs rounded-full px-sm py-1 text-label-sm font-semibold ${
                dark ? "bg-white/12 text-white" : "bg-primary-fixed text-on-primary-fixed-variant"
              }`}
            >
              <Lightning size={14} weight="fill" className={dark ? "text-[#ffc145]" : "text-primary"} />
              {creditsLine}
            </p>

            <div className="mt-md flex flex-1 flex-col gap-md">
              {gives && <FeatureList section={gives} dark={dark} />}
              {others.map((sec) => (
                <FeatureList key={sec.heading ?? sec.items[0]} section={sec} dark={dark} />
              ))}
              {covers && (
                <div className="mt-auto">
                  {covers.heading && (
                    <p className={`text-label-sm font-semibold ${dark ? "text-white/80" : "text-on-surface-variant"}`}>
                      {covers.heading.replace(/:\s*$/, "")}
                    </p>
                  )}
                  <ul className="mt-xs grid grid-cols-3 gap-xs">
                    {covers.items.map((f) => {
                      const m = f.match(COVER)!;
                      const Glyph = coverIcon(f);
                      return (
                        <li
                          key={f}
                          aria-label={f}
                          className={`flex min-w-0 flex-col gap-0.5 rounded-xl px-sm py-sm ${
                            dark ? "bg-white/10" : "bg-surface-container-low"
                          }`}
                        >
                          <Glyph size={18} weight="duotone" className={dark ? "text-[#9db8ff]" : "text-primary"} />
                          <span className={`mt-0.5 text-headline-md font-semibold tabular-nums leading-none ${dark ? "text-white" : "text-on-surface"}`}>
                            {m[1]}
                          </span>
                          <span aria-hidden className={`text-caption leading-tight ${soft}`}>{m[2]}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            <button
              onClick={() => (renewable || !isCurrent) && onChoosePlan(plan.id)}
              disabled={isCurrent && !renewable}
              className={`mt-md sm:mt-lg ${BTN_MD} max-sm:whitespace-normal max-sm:px-sm ${
                isCurrent && !renewable
                  ? `flex cursor-default items-center justify-center rounded-lg font-semibold ${
                      dark ? "bg-white/12 text-white/80" : "bg-surface-container text-on-surface-variant"
                    }`
                  : dark
                    ? BTN_ON_DARK
                    : isPremium ? BTN_PRIMARY : BTN_SECONDARY
              }`}
            >
              {label}
            </button>
          </article>
        );
      })}
    </div>
  );
}

/** The light button on the navy Premium card: still the page's one main action. */
const BTN_ON_DARK = BTN_PRIMARY.replace("bg-primary text-on-primary enabled:hover:bg-primary-container [a]:hover:bg-primary-container", "bg-white text-[#0b1f5c] enabled:hover:bg-primary-fixed");

interface Section {
  heading: string | null;
  items: string[];
}

/** The catalog's features, cut at each heading (a feature ending in ":"). */
function splitSections(features: string[]): Section[] {
  const out: Section[] = [];
  for (const f of features) {
    if (f.trim().endsWith(":")) out.push({ heading: f.trim(), items: [] });
    else if (out.length) out[out.length - 1].items.push(f);
    else out.push({ heading: null, items: [f] });
  }
  return out.filter((sec) => sec.items.length > 0);
}

/** "60 résumé tailoring runs": a count, then what it counts. */
const COVER = /^(\d[\d,]*)\s+(.+)$/;

function coverIcon(f: string): Icon {
  if (/tailor/i.test(f)) return MagicWand;
  if (/letter/i.test(f)) return EnvelopeSimple;
  if (/analys|job description/i.test(f)) return MagnifyingGlass;
  return Lightning;
}

/** An icon for each thing a plan gives, by what it says. */
function featureIcon(f: string): Icon {
  if (/checker report|what to fix/i.test(f)) return ListChecks;
  if (/ats score/i.test(f)) return Gauge;
  if (/tailor/i.test(f)) return MagicWand;
  if (/cover letter|interview|rewrite/i.test(f)) return PenNib;
  if (/renewal/i.test(f)) return CalendarX;
  if (/\bdays?\b|refresh/i.test(f)) return CalendarCheck;
  if (/support/i.test(f)) return Headset;
  return CheckCircle;
}

function FeatureList({ section, dark }: { section: Section; dark: boolean }) {
  return (
    <div>
      {section.heading && (
        <p className={`text-label-sm font-semibold ${dark ? "text-white/80" : "text-on-surface-variant"}`}>{section.heading}</p>
      )}
      <ul className="mt-xs flex flex-col gap-sm">
        {section.items.map((f) => {
          const Glyph = featureIcon(f);
          return (
            <li key={f} className={`flex items-start gap-sm text-body-sm leading-snug ${dark ? "text-white" : "text-on-surface"}`}>
              <Glyph size={18} weight="duotone" className={`mt-px shrink-0 ${dark ? "text-[#9db8ff]" : "text-primary"}`} />
              {f}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
