import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { CompanyAddress } from "@/components/legal/CompanyAddress";
import { COMPANY } from "@/lib/company";
import { PREMIUM_PRICE, PRICING, CREDITS_ADD_UP } from "@/lib/pricing";

const LAST_UPDATED = "December 8, 2026";
const ENTITY_NAME = COMPANY.legalName;
const CONTACT_EMAIL = COMPANY.email;

export const metadata = {
  title: "Shipping and Delivery Policy",
  description: "How KripaX, an online service, is delivered: nothing is shipped, and Premium is added to your account once payment is confirmed.",
  robots: { index: false, follow: true },
};

export default function ShippingPolicyPage() {
  return (
    <LegalPage title="Shipping and Delivery Policy" lead={metadata.description} updated={LAST_UPDATED} art="shipping">
      <p>
        KripaX is a product and service offered by {ENTITY_NAME}, which owns and operates it; payments
        for KripaX are made to {ENTITY_NAME}. KripaX (the &quot;Service&quot;) is an online résumé
        tailoring service. This policy explains how what you buy from it reaches you, and {ENTITY_NAME}{" "}
        (&quot;we&quot;, &quot;us&quot;) is responsible for delivering it. It forms part of our{" "}
        <Link href="/terms">Terms of Service</Link>.
      </p>

      <section>
        <h2>1. No physical shipping</h2>
        <p>
          KripaX is a digital service used in a web browser. We do not sell or ship physical goods, so no
          shipping charges apply and nothing is sent to a postal address. Everything you buy is delivered
          to your KripaX account online.
        </p>
      </section>

      <section>
        <h2>2. What is delivered</h2>
        <p>
          A Premium payment of {PREMIUM_PRICE} gives your account the Premium plan for{" "}
          {PRICING.premiumDays} days and adds {PRICING.premiumCredits} credits to use on the Service&apos;s
          AI features. {CREDITS_ADD_UP} The current plans and prices are on the{" "}
          <Link href="/pricing">Pricing</Link> page.
        </p>
      </section>

      <section>
        <h2>3. When it is delivered</h2>
        <ul>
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
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with the payment
            reference. We will add it, or refund the payment in full, within 3 business days.
          </li>
        </ul>
      </section>

      <section>
        <h2>4. Where it is available</h2>
        <p>
          The Service is available online wherever it can be accessed, subject to our Terms of Service. You
          need a KripaX account, an internet connection and a current web browser to use it.
        </p>
      </section>

      <section>
        <h2>5. Cancellations and refunds</h2>
        <p>
          How to cancel, when we refund, and how long a refund takes are set out in our{" "}
          <Link href="/refunds">Refund and Cancellation Policy</Link>.
        </p>
      </section>

      <section>
        <h2>6. Contact</h2>
        <p>
          Questions about delivery of a purchase can be sent to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. The Service is
          operated by {ENTITY_NAME}.
        </p>
        <CompanyAddress />
      </section>
    </LegalPage>
  );
}
