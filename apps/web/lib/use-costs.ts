"use client";
import { useQuery } from "@tanstack/react-query";
import type { Subscription } from "@career-copilot/types";
import { PRICING } from "@/lib/pricing";
import { subscriptionQuery } from "@/lib/reveal";

const credits = (n: number) => `${n} credit${n === 1 ? "" : "s"}`;

/** What analyzing a job and tailoring to one cost, in words, shown beside
 * the buttons that do it. A job not analyzed yet is checked against the
 * résumé before it is tailored, which is an analysis more. */
export function useJobCosts(): {
  analyze: string;
  tailor: string;
  tailorUnchecked: string;
  basics: string;
  newPoints: string;
} {
  const { data } = useQuery<Subscription>(subscriptionQuery);
  const analyze = data?.costs?.analyze ?? PRICING.costs.analyze;
  const tailor = data?.costs?.tailor ?? PRICING.costs.tailor;
  return {
    analyze: credits(analyze),
    tailor: credits(tailor),
    tailorUnchecked: credits(tailor + analyze),
    basics: credits(data?.costs?.tailor_basics ?? PRICING.costs.tailorBasics),
    newPoints: credits(data?.costs?.tailor_new_points ?? PRICING.costs.tailorNewPoints),
  };
}
