import { create } from "zustand";
import type { Subscription } from "@career-copilot/types";

/**
 * One click to checkout from anywhere in the app (the user, 2026-12-11:
 * "we need to navigate a lot ... make it easier, in one click"). Any button
 * calls openUpgrade(); components/plans/UpgradeHost, mounted once in the app
 * layout, shows the checkout sheet.
 */
export const useUpgradeStore = create<{ open: boolean }>(() => ({ open: false }));

export const openUpgrade = () => useUpgradeStore.setState({ open: true });
export const closeUpgrade = () => useUpgradeStore.setState({ open: false });

// "Get Premium" on the public pages: the visitor signs up or in first, so the
// wish to pay is kept across Google's sign-in and acted on when the app opens.
const INTENT_KEY = "kx-upgrade-intent";
const INTENT_FOR_MS = 30 * 60 * 1000;

export function rememberUpgradeIntent(): void {
  try {
    localStorage.setItem(INTENT_KEY, String(Date.now()));
  } catch {
    // Storage blocked: the visitor lands on the app and upgrades from there.
  }
}

/** True once, if the visitor asked for Premium on the public pages lately. */
export function takeUpgradeIntent(): boolean {
  try {
    const at = Number(localStorage.getItem(INTENT_KEY));
    localStorage.removeItem(INTENT_KEY);
    return Number.isFinite(at) && at > 0 && Date.now() - at < INTENT_FOR_MS;
  } catch {
    return false;
  }
}

/** Days of paid Premium left before the renew offer shows. */
export const RENEW_WITHIN_DAYS = 5;

/**
 * What the app offers this account: "upgrade" on Free, "renew" in the last
 * days of a paid Premium period, or nothing while Premium has a while to
 * run (and never for Premium set by hand, which refills on its own).
 */
export function upgradeOffer(sub: Subscription | undefined, now = Date.now()): "upgrade" | "renew" | null {
  if (!sub) return null;
  if (sub.plan !== "premium") return "upgrade";
  if (!sub.paid || !sub.current_period_end) return null;
  const left = new Date(sub.current_period_end).getTime() - now;
  return left < RENEW_WITHIN_DAYS * 24 * 60 * 60 * 1000 ? "renew" : null;
}
