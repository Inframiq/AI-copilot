"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { Plan, Subscription } from "@career-copilot/types";
import { PlansComparison, plansQuery } from "@/components/plans/PlansComparison";
import { Page, PageHeader } from "@/components/ui/Page";
import { settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import { CheckoutSheet } from "@/components/plans/CheckoutSheet";
import { usePremiumPrice } from "@/lib/premium-price";

export default function PlansPage() {
  const [showUpgrade, setShowUpgrade] = useState(false);
  const subQuery = useQuery<Subscription>(subscriptionQuery);
  const sub = subQuery.data;
  const plans = useQuery<{ plans: Plan[] }>(plansQuery);
  // Dollars open (the API says so): the note says who pays in which currency.
  const dollarsOpen = usePremiumPrice().price.dollars_open === true;
  // The plans, which one is yours, and the shell appear together (lib/reveal).
  const ready = usePageReady(settled(subQuery, plans));

  const header = <PageHeader title="Plans" description="Compare credit allowances and included features." />;

  if (!ready) {
    return (
      <Page width="read">
        {header}
        <div aria-hidden className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="skeleton h-72 rounded-2xl" />
          <div className="skeleton h-72 rounded-2xl" />
        </div>
      </Page>
    );
  }

  return (
    <Page width="read">
      {header}

      <PlansComparison
        variant="full"
        currentPlan={sub?.plan}
        onChoosePlan={(id) => {
          if (id === "premium") setShowUpgrade(true);
        }}
      />

      <p className="text-caption font-normal text-on-surface-variant">
        {dollarsOpen
          ? "Customers in India pay in Indian rupees (INR) and customers outside India in US dollars (USD), set by the country you connect from. Cards issued in India pay in rupees only."
          : "Customers in India pay in Indian rupees (INR); payment in US dollars (USD) from outside India opens later."}{" "}
        Prices are shown before taxes and fees, which are added at checkout: 18% GST and a 2%
        payment processing fee in India, and a 3% payment processing fee outside India. Premium is paid once for 30 days and does not renew
        automatically.
        Payments are processed by Razorpay. See the{" "}
        <Link href="/refunds" className="text-primary hover:underline">Refund and Cancellation Policy</Link> and the{" "}
        <Link href="/shipping" className="text-primary hover:underline">Shipping and Delivery Policy</Link>.
      </p>

      {sub?.costs && (
        <p className="text-caption font-normal text-on-surface-variant">
          Credits are shared across all actions; each figure above assumes the whole allowance is used
          for that action alone. Full rates are listed under Credit Utilization in{" "}
          <Link href="/account" className="text-primary hover:underline">Account</Link>.
        </p>
      )}

      {showUpgrade && (
        <CheckoutSheet mode={sub && sub.plan !== "free" ? "renew" : "upgrade"} onClose={() => setShowUpgrade(false)} />
      )}
    </Page>
  );
}
