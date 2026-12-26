"use client";
import Link from "next/link";
import { Check, Lightning } from "@phosphor-icons/react";
import { rememberUpgradeIntent } from "@/stores/upgrade-store";
import { INR_ADDED, INR_PRICE, INR_WAS, PRICING, USD_ADDED, USD_PRICE, USD_WAS, percentOff, OFFER_LABEL } from "@/lib/pricing";
import { usePremiumPrice } from "@/lib/premium-price";
import { CTA_PRIMARY, CTA_SECONDARY, DISPLAY_FONT, FIGURE } from "@/components/marketing/cta";

interface Tier {
  name: string;
  price: string;
  /** The struck-through price above it, and how much lower the price is. */
  was: string | null;
  off: number;
  per: string;
  /** What checkout adds to the price, under it. */
  includes: string | null;
  tagline: string;
  credits: string;
  features: string[];
  cta: string;
  featured: boolean;
}

function tiers(india: boolean): Tier[] {
  return [
    {
      name: "Free",
      price: india ? "₹0" : "US$0",
      was: null,
      off: 0,
      per: india ? "INR" : "USD",
      includes: null,
      tagline: "Get started with résumé tailoring.",
      credits: `${PRICING.freeCredits} credits, one-time`,
      features: [
        "Résumé tailoring with a job match estimate",
        "Cover letters and bullet rewrites",
        "ATS score for any résumé",
        "PDF export",
      ],
      cta: "Get started free",
      featured: false,
    },
    {
      name: "Premium",
      price: india ? INR_PRICE : USD_PRICE,
      was: india ? INR_WAS : USD_WAS,
      off: india ? percentOff(PRICING.inrWas, PRICING.inr.base) : percentOff(PRICING.usdWas, PRICING.usd.base),
      per: `${india ? "INR" : "USD"} / ${PRICING.premiumDays} days`,
      includes: india ? INR_ADDED : USD_ADDED,
      tagline: "For an active, ongoing job search.",
      credits: `${PRICING.premiumCredits} credits for ${PRICING.premiumDays} days`,
      features: [
        "Everything in Free",
        "Interview Center: questions for each job, with how to answer them",
        "Full ATS Checker report: what to fix and where",
        `${PRICING.premiumDays} days of Premium per payment`,
        "No automatic renewal",
        "Priority support",
      ],
      cta: "Get Premium",
      featured: true,
    },
  ];
}

/**
 * The Pricing page's two plan cards in the public site's palette (the page
 * sits inside .kx-mk), priced for where the visitor is: rupees in India,
 * US dollars elsewhere (lib/premium-price; no toggle, the user 2026-12-18).
 * One above the other on a phone, side by side from 640px; Premium is the
 * ink card.
 */
export function PublicPlanCards() {
  const { dollars, ready } = usePremiumPrice();
  return (
    <div className="flex flex-col gap-lg">
      <div className="grid grid-cols-1 gap-md sm:grid-cols-2 sm:gap-lg" aria-busy={!ready}>
        {tiers(!dollars).map((tier) => {
          const dark = tier.featured;
          return (
            <section
              key={tier.name}
              aria-labelledby={`tier-${tier.name}`}
              className={`flex min-w-0 flex-col rounded-[8px] p-md sm:p-xl ${
                dark
                  ? "bg-[var(--ink)] text-white shadow-[0_40px_80px_-40px_rgba(0,0,0,0.6)]"
                  : "bg-white text-[var(--ink)] shadow-[0_0_0_1px_var(--line),0_30px_60px_-44px_rgba(0,0,0,0.35)]"
              }`}
            >
              <h2
                id={`tier-${tier.name}`}
                className={`text-[15px] font-semibold sm:text-[17px] ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`}
              >
                {tier.name}
              </h2>
              <p className={`mt-sm text-[13px] leading-snug sm:text-[15px] ${dark ? "text-[#b5b5b5]" : "text-[var(--slate)]"}`}>{tier.tagline}</p>
              {tier.was ? (
                <p className={`mt-md flex h-5 items-center gap-sm transition-opacity ${ready ? "" : "opacity-0"}`}>
                  <s
                    data-testid={`was-${tier.name}`}
                    className={`${FIGURE} text-[15px] leading-none text-[var(--slate-2)] decoration-[1.5px] sm:text-[18px] ${
                      dark ? "decoration-[#b5b5b5]" : "decoration-[var(--slate)]"
                    }`}
                  >
                    <span className="sr-only">Was </span>
                    {tier.was}
                  </s>
                  {tier.off > 0 && (
                    <span className="rounded-full bg-[var(--blue)] px-[8px] py-[3px] text-[11px] font-semibold leading-none text-white sm:text-[12px]">
                      {OFFER_LABEL} · {tier.off}% off
                    </span>
                  )}
                </p>
              ) : (
                // Keeps the two prices level when the cards sit side by side.
                <div aria-hidden className="mt-md hidden h-5 sm:block" />
              )}
              <p className={`${tier.was ? "mt-xs" : "mt-xs max-sm:mt-md"} flex flex-wrap items-baseline gap-x-xs transition-opacity ${ready ? "" : "opacity-0"}`}>
                <span
                  data-testid={`price-${tier.name}`}
                  className={`${DISPLAY_FONT} text-[clamp(28px,5vw,52px)] font-semibold leading-none tracking-[-0.04em]`}
                >
                  {tier.price}
                </span>
                <span className={`${FIGURE} text-[12px] sm:text-[14px] ${dark ? "text-[var(--slate-2)]" : "text-[var(--slate-2)]"}`}>{tier.per}</span>
              </p>
              {tier.includes && <p className={`mt-xs ${ready ? "" : "opacity-0"} text-[12px] leading-snug sm:text-[13px] ${dark ? "text-[#b5b5b5]" : "text-[var(--slate)]"}`}>{tier.includes}</p>}
              <p className={`mt-sm flex items-start gap-xs text-[12px] leading-tight sm:text-[14px] ${dark ? "text-white" : "text-[var(--ink)]"}`}>
                <Lightning size={14} weight="fill" className={`mt-[1px] shrink-0 ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`} />
                {tier.credits}
              </p>
              <ul className={`mt-md flex flex-1 flex-col gap-xs border-t pt-md sm:gap-sm ${dark ? "border-[var(--ink-line)]" : "border-[var(--line)]"}`}>
                {tier.features.map((f) => (
                  <li key={f} className={`flex items-start gap-xs text-[12px] leading-snug sm:gap-sm sm:text-[14px] ${dark ? "text-[#d4d4d4]" : "text-[var(--ink)]"}`}>
                    <Check size={14} weight="bold" className={`mt-[2px] shrink-0 ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`} />
                    {f}
                  </li>
                ))}
              </ul>
              <Link
                href="/register"
                // "Get Premium": checkout opens as soon as the app does, after
                // sign-up or sign-in (stores/upgrade-store, UpgradeHost).
                onClick={tier.featured ? rememberUpgradeIntent : undefined}
                className={`mt-lg ${dark ? CTA_PRIMARY : CTA_SECONDARY} h-10 w-full px-sm text-[13px] sm:h-12 sm:text-[15px]`}
              >
                {tier.cta}
              </Link>
            </section>
          );
        })}
      </div>
    </div>
  );
}
