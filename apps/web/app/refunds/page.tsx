import Link from "next/link";
import { LegalBackLink } from "@/components/legal/LegalBackLink";
import { SiteFooter } from "@/components/legal/SiteFooter";
import { CompanyAddress } from "@/components/legal/CompanyAddress";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { CURRENCY_RULE, PREMIUM_PRICE, PRICE_BREAKDOWN, PRICING, CREDITS_ADD_UP } from "@/lib/pricing";

const LAST_UPDATED = "December 15, 2026";
const ENTITY_NAME = "Inframiq Solutions Private Limited";
const CONTACT_EMAIL = "support@inframiq.com";

export const metadata = {
  title: "Refund Policy",
  description: "When KripaX refunds a payment, how to ask for one, and how long it takes.",
  robots: { index: false, follow: true },
};

export default function RefundPolicyPage() {
  return (
    <div className="relative z-[1] min-h-screen flex flex-col">
      <nav className="flex items-center justify-between px-gutter py-lg max-w-[1440px] mx-auto w-full">
        <Link href="/" aria-label="KripaX home" className="flex shrink-0 items-center gap-xs rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          <WordmarkLockup width={128} height={28} priority />
        </Link>
        <LegalBackLink />
      </nav>

      <main className="flex-1 px-gutter py-xxl">
        <article className="max-w-[720px] mx-auto flex flex-col gap-lg">
          <div>
            <h1 className="text-headline-xl text-on-surface mb-sm">Refund and Cancellation Policy</h1>
            <p className="text-body-sm text-on-surface-variant">Last updated: {LAST_UPDATED}</p>
          </div>

          <p className="text-body-md text-on-surface-variant">
            KripaX is a product and service offered by {ENTITY_NAME}, which owns and operates it;
            payments for KripaX are made to {ENTITY_NAME}, and refunds are issued by it.{" "}
            This policy explains when {ENTITY_NAME} (&quot;we&quot;, &quot;us&quot;) refunds a payment for
            KripaX (the &quot;Service&quot;), how to cancel a paid plan, and how long a refund takes. It
            forms part of our{" "}
            <Link href="/terms" className="text-primary hover:underline">Terms of Service</Link> and expands
            on Section 5 of them. If anything shown to you at checkout differs from this policy, what was shown
            at checkout applies to that purchase.
          </p>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">1. What you pay for</h2>
            <ul className="list-disc pl-lg text-body-md text-on-surface-variant flex flex-col gap-xs">
              <li>
                <strong className="text-on-surface">Free plan</strong> - no charge. It comes with a one-time
                allowance of {PRICING.freeCredits} credits, so there is nothing to refund.
              </li>
              <li>
                <strong className="text-on-surface">Premium plan</strong> - {PREMIUM_PRICE} for{" "}
                {PRICING.premiumDays} days, paid once at checkout before the period starts. {CREDITS_ADD_UP}
              </li>
            </ul>
            <p className="text-body-md text-on-surface-variant">
              {CURRENCY_RULE} {PRICE_BREAKDOWN} A refund returns the full amount you paid, including the
              GST and processing fee, unless this policy says otherwise. Current prices are on our{" "}
              <Link href="/pricing" className="text-primary hover:underline">Pricing</Link> page. Payments are
              processed by Razorpay. Premium does not renew automatically: you are charged only when you choose
              to buy or renew it.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">2. Cancelling</h2>
            <p className="text-body-md text-on-surface-variant">
              Because Premium does not renew automatically, there is no subscription to cancel and you will
              never be charged again unless you choose to renew. When a {PRICING.premiumDays}-day period ends,
              your account moves to the Free plan by itself.
            </p>
            <p className="text-body-md text-on-surface-variant">
              If you want to stop using Premium before the period ends, email{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary hover:underline">{CONTACT_EMAIL}</a>{" "}
              from the address on your account. Your resumes, profile, and other content stay in your account
              either way. Ending Premium deletes nothing. Ending Premium early does not by itself refund the
              period. Section 3 sets out when we do refund.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">3. When we refund</h2>
            <p className="text-body-md text-on-surface-variant">
              <strong className="text-on-surface">7-day money-back guarantee.</strong> If Premium isn&apos;t
              right for you, ask for a refund within 7 days of your first Premium payment and we will refund
              it in full. You don&apos;t need to give a reason. This applies once per account, to the first
              Premium payment only, and not to renewals. When we refund it, the {PRICING.premiumCredits} credits and{" "}
              {PRICING.premiumDays} days it added are removed straight away; if that leaves no Premium days, your
              account moves back to the Free plan.
            </p>
            <p className="text-body-md text-on-surface-variant">
              We also refund the full amount of a payment in these cases:
            </p>
            <ul className="list-disc pl-lg text-body-md text-on-surface-variant flex flex-col gap-xs">
              <li>
                <strong className="text-on-surface">Not delivered</strong> - you paid, but Premium was not
                added to your account within 24 hours and we could not add it.
              </li>
              <li>
                <strong className="text-on-surface">Duplicate payment</strong> - you were charged more than
                once for the same period.
              </li>
              <li>
                <strong className="text-on-surface">Billing error</strong> - you were charged a different
                amount from the one shown at checkout, or charged for a plan you did not choose.
              </li>
              <li>
                <strong className="text-on-surface">Unauthorised payment</strong> - someone used your payment
                method without your permission. Please also tell your bank or card issuer.
              </li>
            </ul>
            <p className="text-body-md text-on-surface-variant">
              We refund part of a payment, in proportion to the unused days of the period, in these cases:
            </p>
            <ul className="list-disc pl-lg text-body-md text-on-surface-variant flex flex-col gap-xs">
              <li>
                <strong className="text-on-surface">We could not provide the Service</strong> - paid features
                were unavailable for a substantial part of your period because of a fault on our side or at a
                provider we rely on to run the Service. For an outage of more than 24 hours in a row, you can
                ask us to extend your period instead, as Section 1 of the Terms sets out. Time we have already
                added back is not also refunded.
              </li>
              <li>
                <strong className="text-on-surface">We closed your account or ended the plan</strong> - for
                any reason other than your breach of the Terms of Service, as Section 6 of the Terms sets out.
              </li>
            </ul>
            <p className="text-body-md text-on-surface-variant">
              Outside these cases, payments are non-refundable. That includes renewals, a period you have
              started but not fully used, unused credits, and a change of mind after the 7-day money-back
              window has passed. Nothing in this policy limits
              a right to a refund, cancellation, or withdrawal that the consumer-protection law of your country
              gives you and that cannot be waived. Where such a right applies, we will honour it.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">4. How to ask for a refund</h2>
            <p className="text-body-md text-on-surface-variant">
              Email{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary hover:underline">{CONTACT_EMAIL}</a>{" "}
              from the address on your account: within 7 days of your first Premium payment for the
              money-back guarantee, or within 30 days of the payment in any other case. Include the date and amount of
              the payment, the payment reference from your receipt if you have it, and why you are asking. We
              will reply within 3 business days to tell you whether the refund is approved, or to ask for
              anything else we need.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">5. How long a refund takes</h2>
            <p className="text-body-md text-on-surface-variant">
              We start an approved refund within 7 business days, through Razorpay, in the currency you paid in.
              It goes back to the payment method you paid with. We cannot send it anywhere else. Your bank or
              card issuer usually takes a further 5 to 10 business days to show it on your statement. The
              refund is for the amount we received. We do not refund currency-conversion or other fees charged
              by your bank, so the amount on your statement can differ slightly if exchange rates have moved.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">6. Chargebacks</h2>
            <p className="text-body-md text-on-surface-variant">
              If you think a charge is wrong, please contact us first. Most problems can be fixed faster that
              way than through a dispute with your bank. If you open a chargeback on a Premium payment, paid
              features on your account are paused until it is resolved. If it is resolved in our favour, they
              return as they were. If the payment is returned to you, it is treated as a refund: the{" "}
              {PRICING.premiumCredits} credits and {PRICING.premiumDays} days it added are removed, as Section 3
              describes for a refund. This does not affect your right to dispute a charge with your bank.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">7. Changes to this policy</h2>
            <p className="text-body-md text-on-surface-variant">
              We may update this policy. The version in force when you paid applies to that payment. We will
              post changes on this page with a new &quot;Last updated&quot; date, and give you notice of
              material changes before they apply to you.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">8. Contact</h2>
            <p className="text-body-md text-on-surface-variant">
              Questions about a payment or this policy can be sent to{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary hover:underline">{CONTACT_EMAIL}</a>.
              The Service is operated by {ENTITY_NAME}.
            </p>
            <CompanyAddress />
          </section>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
