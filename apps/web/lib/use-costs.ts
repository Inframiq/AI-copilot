"use client";
import { useQuery } from "@tanstack/react-query";
import type { Subscription } from "@career-copilot/types";
import { PRICING } from "@/lib/pricing";
import { subscriptionQuery } from "@/lib/reveal";

const credits = (n: number) => `${n} credit${n === 1 ? "" : "s"}`;

/** What analyzing a job and tailoring to one cost, in words, shown beside
 * the buttons that do it. */
export function useJobCosts(): { analyze: string; tailor: string } {
  const { data } = useQuery<Subscription>(subscriptionQuery);
  return {
    analyze: credits(data?.costs?.analyze ?? PRICING.costs.analyze),
    tailor: credits(data?.costs?.tailor ?? PRICING.costs.tailor),
  };
}
