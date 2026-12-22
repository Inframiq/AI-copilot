"use client";
import type { AdminUser } from "@career-copilot/types";
import { Sheet, SheetBody } from "@/components/ui/Sheet";
import { changeLabel, changedAt } from "./changes";
import { endDate } from "./ExtendPremium";

/** "Free", "Paid", or Premium an admin gave. */
export const planLabel = (u: AdminUser) => (u.plan !== "premium" ? "Free" : u.paid ? "Paid" : "Premium (by hand)");

/**
 * One user's record, opened from their row. It shows what the Users list
 * already loaded: nothing is asked of the server, and looking is not an
 * action, so nothing goes to the Logs tab.
 */
export function UserDetailsSheet({ user: u, onClose }: { user: AdminUser; onClose: () => void }) {
  const facts: [string, string][] = [
    ["Plan", planLabel(u)],
    ["Status", u.status === "active" ? "Active" : "Inactive"],
    ["Credits left", `${u.credits_remaining} of ${u.credits_allotment}`],
    ...(u.plan === "premium" && u.current_period_end
      ? ([[u.paid ? "Premium ends" : "Credits refill", endDate(u.current_period_end)]] as [string, string][])
      : []),
    ["Joined", u.created_at ? changedAt(u.created_at) : "-"],
    ["Last sign-in", u.last_sign_in_at ? changedAt(u.last_sign_in_at) : "-"],
    ...(u.last_change
      ? ([["Last change", changeLabel(u.last_change) + (u.last_change_at ? `, ${changedAt(u.last_change_at)}` : "")]] as [string, string][])
      : []),
  ];
  return (
    <Sheet labelledBy="user-title" onClose={onClose}>
      <SheetBody>
        <div className="flex flex-col gap-md">
          <div className="pr-xl">
            <h2 id="user-title" className="text-headline-md text-on-surface break-words">{u.name ?? "User"}</h2>
            <p className="mt-xs select-all text-body-md text-on-surface-variant break-all">{u.email ?? "No email"}</p>
          </div>
          <dl className="divide-y divide-line rounded-xl bg-surface-container-low px-md">
            {facts.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-md py-sm">
                <dt className="shrink-0 text-label-sm text-on-surface-variant">{label}</dt>
                <dd className="text-right text-body-sm text-on-surface">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </SheetBody>
    </Sheet>
  );
}
