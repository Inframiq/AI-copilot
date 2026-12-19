"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarCheck, Receipt, ShieldCheck, type Icon } from "@phosphor-icons/react";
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

      <ul aria-label="About paying" className="grid grid-cols-1 gap-sm sm:grid-cols-3">
        <Fact icon={ShieldCheck} title="Secure payment" line="Processed by Razorpay" />
        <Fact icon={CalendarCheck} title="Paid once for 30 days" line="No automatic renewal" />
        <Fact icon={Receipt} title="Tax invoice" line="For every payment" />
      </ul>

      <div className="flex flex-col gap-xs text-caption font-normal text-on-surface-variant">
        <p>
          {dollarsOpen
            ? "Prices follow the country you connect from: Indian rupees in India, US dollars elsewhere. Cards issued in India pay in rupees."
            : "Prices are in Indian rupees. Payment in US dollars from outside India opens later."}{" "}
          See the <Link href="/refunds" className="text-primary hover:underline">Refund and Cancellation Policy</Link> and the{" "}
          <Link href="/shipping" className="text-primary hover:underline">Shipping and Delivery Policy</Link>.
        </p>
        {sub?.costs && (
          <p>
            Credits are shared across all actions; each figure assumes all of them go to that one action. Full rates
            are under Credit Utilization in <Link href="/account" className="text-primary hover:underline">Account</Link>.
          </p>
        )}
      </div>

      {showUpgrade && (
        <CheckoutSheet mode={sub && sub.plan !== "free" ? "renew" : "upgrade"} onClose={() => setShowUpgrade(false)} />
      )}
    </Page>
  );
}

function Fact({ icon: Glyph, title, line }: { icon: Icon; title: string; line: string }) {
  return (
    <li className="flex items-center gap-sm rounded-xl border border-line bg-surface-container-lowest px-md py-sm">
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-fixed text-primary">
        <Glyph size={20} weight="duotone" />
      </span>
      <span className="min-w-0">
        <span className="block text-label-md font-semibold text-on-surface">{title}</span>
        <span className="block text-caption text-on-surface-variant">{line}</span>
      </span>
    </li>
  );
}
