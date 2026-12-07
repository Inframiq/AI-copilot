"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, Lightning } from "@phosphor-icons/react";
import { INR_PRICE, PRICING, USD_PRICE } from "@/lib/pricing";
import { RegionToggle, type PriceRegion } from "@/components/plans/RegionToggle";

interface Tier {
  name: string;
  price: string;
  per: string;
  /** What the price includes, under it. */
  includes: string | null;
  tagline: string;
  credits: string;
  features: string[];
  cta: string;
  featured: boolean;
}

function tiers(region: PriceRegion): Tier[] {
  const india = region === "india";
  return [
    {
      name: "Free",
      price: india ? "₹0" : "US$0",
      per: india ? "INR" : "USD",
      includes: null,
      tagline: "Get started with résumé tailoring.",
      credits: `${PRICING.freeCredits} credits, one-time`,
      features: [
        "Résumé tailoring with an ATS match score",
        "Cover letters, interview questions and bullet rewrites",
        "PDF export",
      ],
      cta: "Get Started Free",
      featured: false,
    },
    {
      name: "Premium",
      price: india ? INR_PRICE : USD_PRICE,
      per: `${india ? "INR" : "USD"} / ${PRICING.premiumDays} days`,
      includes: india
        ? `Incl. ${PRICING.gstPercent}% GST and ${PRICING.inrFeePercent}% processing fee`
        : `Incl. ${PRICING.usdFeePercent}% international processing fee`,
      tagline: "For an active, ongoing job search.",
      credits: `${PRICING.premiumCredits} credits for ${PRICING.premiumDays} days`,
      features: [
        "Everything in Free",
        `${PRICING.premiumDays} days of Premium per payment`,
        "No automatic renewal",
        "Priority support",
      ],
      cta: "Get Premium",
      featured: true,
    },
  ];
}

/** The Pricing page's two plan cards, with the India / International switch. */
export function PublicPlanCards() {
  const [region, setRegion] = useState<PriceRegion>("india");
  return (
    <div className="flex flex-col gap-md">
      <RegionToggle value={region} onChange={setRegion} />
      <div className="grid grid-cols-2 gap-sm sm:gap-gutter">
        {tiers(region).map((tier) => (
          <section
            key={tier.name}
            aria-labelledby={`tier-${tier.name}`}
            className={`min-w-0 rounded-2xl border p-md sm:p-lg flex flex-col ${
              tier.featured
                ? "border-primary/40 bg-primary/[0.03] shadow-lg shadow-primary/5"
                : "border-outline-variant/40 bg-white/70"
            }`}
          >
            <h2 id={`tier-${tier.name}`} className="text-headline-md text-on-surface font-semibold">{tier.name}</h2>
            <p className="text-body-sm text-on-surface-variant mt-xs leading-snug">{tier.tagline}</p>
            <p className="mt-sm flex flex-wrap items-baseline gap-x-xs">
              <span data-testid={`price-${tier.name}`} className="text-headline-xl text-on-surface font-bold">{tier.price}</span>
              <span className="text-body-md text-on-surface-variant">{tier.per}</span>
            </p>
            {tier.includes && <p className="text-body-sm text-on-surface-variant">{tier.includes}</p>}
            <p className="text-body-sm text-on-surface-variant mt-xs flex items-start gap-xs leading-tight">
              <Lightning size={14} weight="fill" className="text-primary shrink-0 mt-[2px]" />
              {tier.credits}
            </p>
            <ul className="mt-md flex flex-col gap-xs sm:gap-sm flex-1">
              {tier.features.map((f) => (
                <li key={f} className="flex items-start gap-xs sm:gap-sm text-body-sm text-on-surface leading-snug">
                  <Check size={14} weight="bold" className="text-success-accent shrink-0 mt-[2px]" />
                  {f}
                </li>
              ))}
            </ul>
            <Link
              href="/register"
              className={`mt-lg py-sm sm:py-md rounded-xl text-center text-label-md font-semibold transition-colors ${
                tier.featured
                  ? "bg-primary text-on-primary hover:opacity-90"
                  : "border border-outline-variant/60 text-on-surface hover:bg-surface-container-high/50"
              }`}
            >
              {tier.cta}
            </Link>
          </section>
        ))}
      </div>
    </div>
  );
}
