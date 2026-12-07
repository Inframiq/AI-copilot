import Link from "next/link";
import { Check, Lightning } from "@phosphor-icons/react/dist/ssr";
import { LegalBackLink } from "@/components/legal/LegalBackLink";
import { SiteFooter } from "@/components/legal/SiteFooter";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { COMPANY } from "@/lib/company";
import { CURRENCY_RULE, INR_PRICE, PREMIUM_PRICE, PRICE_BREAKDOWN, PRICING, USD_PRICE, covers } from "@/lib/pricing";

export const metadata = {
  title: "Pricing",
  description: `KripaX pricing: a Free plan with ${PRICING.freeCredits} credits, and Premium at ${PREMIUM_PRICE} for ${PRICING.premiumDays} days with ${PRICING.premiumCredits} credits.`,
  alternates: { canonical: "/pricing" },
};

const LINK = "text-primary hover:underline";

interface Tier {
  name: string;
  price: string;
  per: string | null;
  /** What the main price includes, under it. */
  includes: string | null;
  /** The price outside India, under the main one. */
  otherPrice: string | null;
  tagline: string;
  credits: string;
  features: string[];
  cta: string;
  featured: boolean;
}

const TIERS: Tier[] = [
  {
    name: "Free",
    price: "₹0",
    per: "INR",
    includes: null,
    otherPrice: "Outside India: US$0",
    tagline: "Get started with résumé tailoring.",
    credits: `${PRICING.freeCredits} credits, one-time`,
    features: [
      "Résumé tailoring with an ATS match score",
      "Cover letters, interview questions and bullet rewrites",
      "PDF export",
      "No card needed",
    ],
    cta: "Get Started Free",
    featured: false,
  },
  {
    name: "Premium",
    price: INR_PRICE,
    per: `INR / ${PRICING.premiumDays} days`,
    includes: `Incl. ${PRICING.gstPercent}% GST and ${PRICING.inrFeePercent}% processing fee`,
    otherPrice: `Outside India: ${USD_PRICE} / ${PRICING.premiumDays} days, incl. ${PRICING.usdFeePercent}% processing fee`,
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

export default function PricingPage() {
  return (
    <div className="relative z-[1] min-h-screen flex flex-col">
      <nav className="flex items-center justify-between px-gutter py-lg max-w-[1440px] mx-auto w-full">
        <Link href="/" aria-label="KripaX home" className="flex shrink-0 items-center gap-xs rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          <WordmarkLockup width={128} height={28} priority />
        </Link>
        <LegalBackLink />
      </nav>

      <main className="flex-1 px-gutter py-xxl">
        <div className="max-w-[900px] mx-auto flex flex-col gap-xl">
          <header className="flex flex-col gap-sm">
            <h1 className="text-headline-xl text-on-surface">Pricing</h1>
            <p className="text-body-md text-on-surface-variant">
              Start free. Upgrade to Premium when you need more credits. {CURRENCY_RULE} Prices include
              all taxes and fees, and the amount shown at checkout is the full amount charged.
            </p>
          </header>

          <div className="grid grid-cols-2 gap-sm sm:gap-gutter">
            {TIERS.map((tier) => (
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
                  {tier.per && <span className="text-body-md text-on-surface-variant">{tier.per}</span>}
                </p>
                {tier.includes && (
                  <p className="text-body-sm text-on-surface-variant">{tier.includes}</p>
                )}
                {tier.otherPrice && (
                  <p data-testid={`other-price-${tier.name}`} className="mt-xs text-body-sm text-on-surface">{tier.otherPrice}</p>
                )}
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

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">What the credits cover</h2>
            <p className="text-body-md text-on-surface-variant">
              Each AI action uses credits from your allowance: a résumé tailoring run uses{" "}
              {PRICING.costs.tailor}, a cover letter {PRICING.costs.coverLetter}, and a job description
              analysis {PRICING.costs.analyze}. Spent on one action alone, the allowances cover up to:
            </p>
            <div className="grid grid-cols-2 gap-sm sm:gap-gutter text-body-sm text-on-surface-variant">
              <div>
                <p className="font-semibold text-on-surface">Free ({PRICING.freeCredits} credits)</p>
                <ul className="list-disc pl-lg">{covers(PRICING.freeCredits).map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
              <div>
                <p className="font-semibold text-on-surface">Premium ({PRICING.premiumCredits} credits)</p>
                <ul className="list-disc pl-lg">{covers(PRICING.premiumCredits).map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">How payment works</h2>
            <ul className="list-disc pl-lg text-body-md text-on-surface-variant flex flex-col gap-xs">
              <li>
                Premium costs {PREMIUM_PRICE} for {PRICING.premiumDays} days. You pay once, at checkout, before
                the period starts.
              </li>
              <li>
                {PRICE_BREAKDOWN}
              </li>
              <li>
                Premium does not renew automatically and your card is never charged again on its own. To keep
                Premium after {PRICING.premiumDays} days, renew it from the Plans page in your account.
              </li>
              <li>
                Payments are processed securely by Razorpay. KripaX does not see or store your card details.
              </li>
              <li>
                Premium and its credits are added to your account as soon as the payment is confirmed. See the{" "}
                <Link href="/shipping" className={LINK}>Shipping and Delivery Policy</Link>.
              </li>
              <li>
                Not right for you? Ask within 7 days of your first Premium payment for a full refund. See the{" "}
                <Link href="/refunds" className={LINK}>Refund and Cancellation Policy</Link>.
              </li>
            </ul>
            <p className="text-body-md text-on-surface-variant">
              Payments for {COMPANY.product} are made to {COMPANY.legalName}. Questions about pricing:{" "}
              <a href={`mailto:${COMPANY.email}`} className={LINK}>{COMPANY.email}</a>.
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
