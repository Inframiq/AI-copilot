"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lightning } from "@phosphor-icons/react";
import { subscriptionQuery, useShellRevealed } from "@/lib/reveal";
import type { Subscription } from "@career-copilot/types";

/** Stands in, unseen, for the balance while it loads — two-digit numbers, so
 * the placeholder is the width the real meter will be. */
const PLACEHOLDER: Subscription = {
  plan: "free",
  status: "active",
  credits_remaining: 50,
  credits_allotment: 50,
  current_period_end: null,
  renews: false,
  costs: { tailor: 10, cover_letter: 3, rewrite_bullet: 1, analyze: 1 },
};

/** The meter's link, or while loading a shimmering box of its exact size with
 * nothing readable in it — never a made-up number. */
function MeterBox({ ghost, className, summary, children }: {
  ghost: boolean;
  className: string;
  summary?: string;
  children: ReactNode;
}) {
  if (ghost) {
    return (
      <div aria-hidden className={`${className} skeleton border-transparent! pointer-events-none`}>
        <span className="contents invisible">{children}</span>
      </div>
    );
  }
  return (
    <Link href="/account" title={summary} aria-label={summary} className={className}>
      {children}
    </Link>
  );
}

/**
 * The signed-in user's credit balance. `compact` sits in the phone's top bar,
 * `full` is the card in the laptop sidebar. Both link to /account. Until the balance
 * — and the rest of the shell (lib/reveal) — has loaded it is a placeholder
 * of the same size, so nothing moves when it arrives.
 */
export function CreditMeter({
  variant = "compact",
}: {
  /** "rail" is the collapsed-sidebar form: the rail is 72px and the aside's
   * own padding leaves ~40px of usable width, where "compact" (px-md + icon +
   * count + "/ allotment") needs roughly 100px and spills out. */
  variant?: "compact" | "full" | "rail";
}) {
  const { data: loaded } = useQuery<Subscription>(subscriptionQuery);
  const revealed = useShellRevealed();
  const ghost = !loaded || !revealed;
  const data = ghost ? PLACEHOLDER : loaded;

  const { credits_remaining, plan } = data;
  const tailorCost = data.costs?.tailor ?? 10;
  const low = credits_remaining < tailorCost;
  // The count alone, no "of N": a payment adds to the balance, so there is
  // no fixed total to measure against (the user, 2026-12-08). Always
  // "left": a bare number reads as either used or remaining.
  const summary = `${credits_remaining} ${credits_remaining === 1 ? "credit" : "credits"} left`;

  if (variant === "rail") {
    return (
      <MeterBox
        ghost={ghost}
        summary={summary}
        className={`flex flex-col items-center justify-center gap-0.5 px-0 py-2 rounded-lg border tabular text-label-sm font-semibold transition-colors ${
          low
            ? "border-error/40 text-error bg-error/5 hover:bg-error/10"
            : "border-outline-variant text-on-surface-variant hover:bg-surface-container-high/50"
        }`}
      >
        <Lightning size={16} weight="fill" className={low ? "text-error" : "text-primary"} />
        {credits_remaining}
      </MeterBox>
    );
  }

  if (variant === "compact") {
    return (
      <MeterBox
        ghost={ghost}
        summary={summary}
        className={`tap shrink-0 whitespace-nowrap flex items-center gap-0.5 min-[380px]:gap-xs h-7 px-1.5 min-[380px]:px-2 rounded-lg border text-label-sm font-semibold transition-colors ${
          low
            ? "border-error/40 text-error bg-error/5 hover:bg-error/10"
            : "border-outline-variant text-on-surface-variant hover:bg-surface-container-high/50"
        }`}
      >
        <Lightning size={16} weight="fill" className={low ? "text-error" : "text-primary"} />
        {/* A phone's top bar also holds search, help, feedback and the
            avatar: there the count stands alone, as on the sidebar rail.
            The tooltip and accessible name keep the full sentence. */}
        <span>
          {credits_remaining}
          <span className="hidden xl:inline font-normal"> left</span>
        </span>
      </MeterBox>
    );
  }

  return (
    <MeterBox
      ghost={ghost}
      className="block rounded-lg border border-line bg-surface-container-lowest px-sm py-2 hover:border-outline-variant transition-colors"
    >
      <div className="flex items-center justify-between">
        <span className="text-label-sm text-on-surface flex items-center gap-1.5">
          <Lightning size={14} weight="fill" className={low ? "text-error" : "text-primary"} />
          Credits left
        </span>
        <span className={`text-label-md font-semibold tabular ${low ? "text-error" : "text-on-surface"}`}>
          {credits_remaining}
        </span>
      </div>
      <span className="block pl-5 text-caption text-on-surface-variant capitalize">{plan} plan</span>
    </MeterBox>
  );
}
