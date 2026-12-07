import Link from "next/link";
import { LegalBackLink } from "@/components/legal/LegalBackLink";
import { SiteFooter } from "@/components/legal/SiteFooter";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { COMPANY } from "@/lib/company";
import { CURRENCY_RULE, PREMIUM_PRICE, PRICE_BREAKDOWN, PRICING, covers } from "@/lib/pricing";
import { PublicPlanCards } from "@/components/plans/PublicPlanCards";

export const metadata = {
  title: "Pricing",
  description: `KripaX pricing: a Free plan with ${PRICING.freeCredits} credits, and Premium at ${PREMIUM_PRICE} for ${PRICING.premiumDays} days with ${PRICING.premiumCredits} credits.`,
  alternates: { canonical: "/pricing" },
};

const LINK = "text-primary hover:underline";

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

          <PublicPlanCards />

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
                Premium does not renew automatically, and nothing is charged again unless you choose to renew. To keep
                Premium after {PRICING.premiumDays} days, renew it from the Plans page in your account.
              </li>
              <li>
                Payments are processed securely by Razorpay. KripaX does not see or store your payment details.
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
