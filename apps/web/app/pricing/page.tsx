import Link from "next/link";
import { LandingNav } from "@/components/marketing/LandingNav";
import { LandingFooter } from "@/components/marketing/LandingFooter";
import { DISPLAY_FONT, EYEBROW, FIGURE } from "@/components/marketing/cta";
import { COMPANY } from "@/lib/company";
import { COUPON_RULE, CURRENCY_RULE, PREMIUM_PRICE, PRICE_BREAKDOWN, PRICING, covers, CREDITS_ADD_UP } from "@/lib/pricing";
import { PublicPlanCards } from "@/components/plans/PublicPlanCards";

export const metadata = {
  title: "Pricing",
  description: `KripaX pricing: a Free plan with ${PRICING.freeCredits} credits, and Premium at ${PREMIUM_PRICE} for ${PRICING.premiumDays} days with ${PRICING.premiumCredits} credits.`,
  alternates: { canonical: "/pricing" },
};

const LINK = "text-[var(--blue)] underline-offset-2 hover:underline";
const LABEL = `${FIGURE} text-[14px] font-semibold text-[var(--ink)]`;

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <LandingNav />

      <main className="flex-1">
        <div className="mx-auto max-w-[var(--read)] px-gutter pb-[var(--section)] pt-[32px] sm:pt-[56px] lg:pb-[120px] lg:pt-[72px]">
          <header className="max-w-[44rem]">
            <p className={`${EYEBROW} text-[var(--blue)]`}>Pricing</p>
            <h1
              className={`${DISPLAY_FONT} mt-md text-[clamp(40px,6vw,76px)] font-semibold leading-[1] tracking-[-0.045em] text-[var(--ink)]`}
            >
              Start free. Upgrade when you need more.
            </h1>
            <p className="mt-lg text-[15px] leading-[1.6] text-[var(--slate)] sm:text-[19px]">
              Premium adds credits for an active job search and opens the full ATS Checker report.{" "}
              {/* Phones: the currency and tax notes are in "How payment works" below. */}
              <span className="max-sm:hidden">
                {CURRENCY_RULE} Prices are shown before taxes and fees, which checkout adds, and the total shown at checkout is the full
                amount charged.
              </span>
            </p>
          </header>

          <div className="mt-[56px]">
            <PublicPlanCards />
          </div>

          <section className="mt-[56px] grid lg:mt-[96px] gap-lg md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-[56px]">
            <div>
              <h2 className={`${DISPLAY_FONT} text-[clamp(24px,2.6vw,32px)] font-semibold leading-[1.1] tracking-[-0.025em] text-[var(--ink)]`}>
                What the credits cover
              </h2>
            </div>
            <div>
              <p className="text-[16px] leading-[1.6] text-[var(--slate)]">
                Each AI action uses credits from your allowance: a résumé tailoring run uses{" "}
                {PRICING.costs.tailor}, a cover letter {PRICING.costs.coverLetter}, and a job description
                analysis {PRICING.costs.analyze}. An ATS Checker score uses {PRICING.costs.atsCheck}. Spent on one action alone, the allowances cover up to:
              </p>
              <div className="mt-lg grid grid-cols-2 gap-sm sm:gap-lg">
                <div className="rounded-[8px] bg-[var(--mist)] p-md sm:p-lg">
                  <p className={LABEL}>Free ({PRICING.freeCredits} credits)</p>
                  <ul className="mt-sm flex flex-col gap-[6px] text-[13px] leading-snug text-[var(--ink)] sm:text-[15px]">
                    {covers(PRICING.freeCredits).map((c) => <li key={c}>{c}</li>)}
                  </ul>
                </div>
                <div className="rounded-[8px] bg-[var(--mist)] p-md sm:p-lg">
                  <p className={LABEL}>Premium ({PRICING.premiumCredits} credits)</p>
                  <ul className="mt-sm flex flex-col gap-[6px] text-[13px] leading-snug text-[var(--ink)] sm:text-[15px]">
                    {covers(PRICING.premiumCredits).map((c) => <li key={c}>{c}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <section className="mt-[48px] grid lg:mt-[80px] gap-lg md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-[56px]">
            <div>
              <h2 className={`${DISPLAY_FONT} text-[clamp(24px,2.6vw,32px)] font-semibold leading-[1.1] tracking-[-0.025em] text-[var(--ink)]`}>
                How payment works
              </h2>
            </div>
            <div>
              <ul className="flex flex-col text-[16px] leading-[1.6] text-[var(--ink)]">
                <li className="border-t border-[var(--line)] py-md">
                  Premium costs {PREMIUM_PRICE} for {PRICING.premiumDays} days. You pay once, at checkout, before
                  the period starts.
                </li>
                <li className="border-t border-[var(--line)] py-md">{PRICE_BREAKDOWN}</li>
                <li className="border-t border-[var(--line)] py-md">{COUPON_RULE}</li>
                <li className="border-t border-[var(--line)] py-md">
                  Premium does not renew automatically, and nothing is charged again unless you choose to renew. To keep
                  Premium after {PRICING.premiumDays} days, renew it from the Plans page in your account.{" "}
                  {CREDITS_ADD_UP}
                </li>
                <li className="border-t border-[var(--line)] py-md">
                  Payments are processed securely by Razorpay. KripaX does not see or store your payment details.
                </li>
                <li className="border-t border-[var(--line)] py-md">
                  Premium and its credits are added to your account as soon as the payment is confirmed. See the{" "}
                  <Link href="/shipping" className={LINK}>Shipping and Delivery Policy</Link>.
                </li>
                <li className="border-y border-[var(--line)] py-md">
                  Not right for you? Ask within 7 days of your first Premium payment for a full refund. See the{" "}
                  <Link href="/refunds" className={LINK}>Refund and Cancellation Policy</Link>.
                </li>
              </ul>
              <p className="mt-lg text-[15px] leading-[1.6] text-[var(--slate)]">
                Payments for {COMPANY.product} are made to {COMPANY.legalName}. Questions about pricing:{" "}
                <a href={`mailto:${COMPANY.email}`} className={LINK}>{COMPANY.email}</a>.
              </p>
            </div>
          </section>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
