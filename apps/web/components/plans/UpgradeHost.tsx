"use client";
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { Subscription } from "@career-copilot/types";
import { useBasics } from "@/lib/basics";
import { subscriptionQuery } from "@/lib/reveal";
import { CheckoutSheet } from "@/components/plans/CheckoutSheet";
import { closeUpgrade, openUpgrade, takeUpgradeIntent, useUpgradeStore } from "@/stores/upgrade-store";

/**
 * The app's one checkout sheet, opened by openUpgrade() from the top bar,
 * the Dashboard, the avatar menu, the out-of-credits dialog or Account. Also
 * opens for a link with ?upgrade=1 (the parameter is then removed), and for
 * a visitor who pressed "Get Premium" on the public pages before signing in.
 * Onboarding keeps its own plan choice, so neither opens it there, nor on a
 * page about to lead there (BasicsGate): the wish is kept for its plan step.
 */
export function UpgradeHost() {
  const open = useUpgradeStore((s) => s.open);
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const { data: sub } = useQuery<Subscription>(subscriptionQuery);

  const away = useBasics() !== "done" || pathname.startsWith("/onboarding");

  const asked = params.get("upgrade") === "1";
  useEffect(() => {
    if (away) return;
    if (asked) {
      openUpgrade();
      const rest = new URLSearchParams(params.toString());
      rest.delete("upgrade");
      router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
    }
  }, [asked, away, pathname, params, router]);

  useEffect(() => {
    if (away || !sub) return;
    if (!takeUpgradeIntent()) return;
    // Already on running Premium (paid during onboarding, say): nothing to do.
    if (sub.plan === "premium" && sub.status === "active") return;
    openUpgrade();
  }, [away, pathname, sub]);

  // Leaving the page closes it, like every other sheet.
  useEffect(() => closeUpgrade, [pathname]);

  if (!open) return null;
  return <CheckoutSheet mode={sub && sub.plan === "premium" ? "renew" : "upgrade"} onClose={closeUpgrade} />;
}
