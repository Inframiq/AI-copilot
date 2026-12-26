import { useQuery } from "@tanstack/react-query";
import type { Subscription } from "@career-copilot/types";
import { subscriptionQuery } from "@/lib/reveal";

/** Interview prep is Premium's (the user, 2026-12-26). The server decides
 * (apps/api/app/services/prep_access.py); this is only what pages show. An
 * unknown plan isn't called locked. */
export function usePrepAccess() {
  const query = useQuery<Subscription>(subscriptionQuery);
  const sub = query.data;
  return { locked: !!sub?.plan && !(sub.plan === "premium" && sub.status === "active"), subscription: sub, query };
}
