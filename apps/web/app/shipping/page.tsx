import Link from "next/link";
import { LegalBackLink } from "@/components/legal/LegalBackLink";
import { SiteFooter } from "@/components/legal/SiteFooter";
import { CompanyAddress } from "@/components/legal/CompanyAddress";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { COMPANY } from "@/lib/company";
import { PREMIUM_PRICE, PRICING, CREDITS_ADD_UP } from "@/lib/pricing";

const LAST_UPDATED = "December 7, 2026";
const ENTITY_NAME = COMPANY.legalName;
const CONTACT_EMAIL = COMPANY.email;
const LINK = "text-primary hover:underline";

export const metadata = {
  title: "Shipping and Delivery Policy",
  description: "How KripaX, an online service, is delivered: nothing is shipped, and Premium is added to your account once payment is confirmed.",
  robots: { index: false, follow: true },
};

export default function ShippingPolicyPage() {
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
            <h1 className="text-headline-xl text-on-surface mb-sm">Shipping and Delivery Policy</h1>
            <p className="text-body-sm text-on-surface-variant">Last updated: {LAST_UPDATED}</p>
          </div>

          <p className="text-body-md text-on-surface-variant">
            KripaX is a product and service offered by {ENTITY_NAME}, which owns and operates it; payments
            for KripaX are made to {ENTITY_NAME}. KripaX (the &quot;Service&quot;) is an online résumé
            tailoring service. This policy explains how what you buy from it reaches you, and {ENTITY_NAME}
            (&quot;we&quot;, &quot;us&quot;) is responsible for delivering it. It forms part of our{" "}
            <Link href="/terms" className={LINK}>Terms of Service</Link>.
          </p>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">1. No physical shipping</h2>
            <p className="text-body-md text-on-surface-variant">
              KripaX is a digital service used in a web browser. We do not sell or ship physical goods, so no
              shipping charges apply and nothing is sent to a postal address. Everything you buy is delivered
              to your KripaX account online.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">2. What is delivered</h2>
            <p className="text-body-md text-on-surface-variant">
              A Premium payment of {PREMIUM_PRICE} gives your account the Premium plan for{" "}
              {PRICING.premiumDays} days and adds {PRICING.premiumCredits} credits to use on the Service&apos;s
              AI features. {CREDITS_ADD_UP} The current plans and prices are on the{" "}
              <Link href="/pricing" className={LINK}>Pricing</Link> page.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">3. When it is delivered</h2>
            <ul className="list-disc pl-lg text-body-md text-on-surface-variant flex flex-col gap-xs">
              <li>
                Premium and its credits are added to the account you paid from as soon as the payment is
                confirmed, normally within a few minutes.
              </li>
              <li>
                The {PRICING.premiumDays}-day period starts when Premium is added to your account.
              </li>
              <li>
                A payment confirmation is sent to the email address used at checkout.
              </li>
              <li>
                If Premium has not appeared in your account within 24 hours of a successful payment, email{" "}
                <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>{CONTACT_EMAIL}</a> with the payment
                reference. We will add it, or refund the payment in full, within 3 business days.
              </li>
            </ul>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">4. Where it is available</h2>
            <p className="text-body-md text-on-surface-variant">
              The Service is available online wherever it can be accessed, subject to our Terms of Service. You
              need a KripaX account, an internet connection and a current web browser to use it.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">5. Cancellations and refunds</h2>
            <p className="text-body-md text-on-surface-variant">
              How to cancel, when we refund, and how long a refund takes are set out in our{" "}
              <Link href="/refunds" className={LINK}>Refund and Cancellation Policy</Link>.
            </p>
          </section>

          <section className="flex flex-col gap-sm">
            <h2 className="text-headline-md text-on-surface font-semibold">6. Contact</h2>
            <p className="text-body-md text-on-surface-variant">
              Questions about delivery of a purchase can be sent to{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>{CONTACT_EMAIL}</a>. The Service is
              operated by {ENTITY_NAME}.
            </p>
            <CompanyAddress />
          </section>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
