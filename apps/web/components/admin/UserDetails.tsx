"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { AdminUser } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { BTN_DANGER, BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { Sheet, SheetBody } from "@/components/ui/Sheet";
import { changeLabel, changedAt } from "./changes";
import { canExtend, endDate } from "./ExtendPremium";
import { Initials } from "./parts";

/** "Free", "Paid", or Premium an admin gave. */
export const planLabel = (u: AdminUser) => (u.plan !== "premium" ? "Free" : u.paid ? "Paid" : "Premium (by hand)");

/**
 * One user's record, opened from their row, and what an admin can do to it.
 * It shows what the Users list already loaded: looking asks nothing of the
 * server and is not an action, so it never goes to the Logs tab.
 */
export function UserDetailsSheet({ user: u, onClose, onExtend }: { user: AdminUser; onClose: () => void; onExtend: () => void }) {
  const queryClient = useQueryClient();
  // Premium taken away by a stray click is a customer's loss: asked once more.
  const [sure, setSure] = useState(false);
  const change = useMutation({
    mutationFn: (what: "free" | "premium" | "refill") =>
      what === "refill" ? apiClient.refreshUserCredits(u.id) : apiClient.updateUserPlan(u.id, what),
    onSuccess: (updated) => {
      setSure(false);
      queryClient.setQueryData<AdminUser[]>(["admin-users"], (old) => old?.map((x) => (x.id === updated.id ? updated : x)));
    },
  });
  const busy = change.isPending;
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
    <Sheet labelledBy="user-title" onClose={onClose} dismissible={!busy}>
      <SheetBody>
        <div className="flex flex-col gap-md">
          <div className="flex items-center gap-3 pr-xl">
            <Initials large name={u.name} email={u.email} strong={u.plan === "premium" && u.paid} />
            <div className="min-w-0">
              <h2 id="user-title" className="text-headline-md text-on-surface break-words">{u.name ?? "User"}</h2>
              <p className="select-all text-body-md text-on-surface-variant break-all">{u.email ?? "No email"}</p>
            </div>
          </div>
          <dl className="divide-y divide-line rounded-xl bg-surface-container-low px-md">
            {facts.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-md py-sm">
                <dt className="shrink-0 text-label-sm text-on-surface-variant">{label}</dt>
                <dd className="text-right text-body-sm text-on-surface">{value}</dd>
              </div>
            ))}
          </dl>
          {change.isError && (
            <p role="alert" className="text-body-sm text-error">
              {change.error instanceof Error && change.error.message ? change.error.message : "That wasn't saved. Try again."}
            </p>
          )}
          {sure ? (
            <div className="flex flex-col gap-sm rounded-xl bg-error-container p-md">
              <p className="text-body-md text-on-surface">
                Take Premium away now?{u.paid && " This customer paid for it."}
              </p>
              <div className="grid grid-cols-2 gap-sm">
                <button data-autofocus onClick={() => setSure(false)} disabled={busy} className={`${BTN_SECONDARY} ${BTN_MD}`}>Keep Premium</button>
                <button onClick={() => change.mutate("free")} disabled={busy} className={`${BTN_DANGER} ${BTN_MD}`}>Downgrade</button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
              {canExtend(u) && <button onClick={onExtend} disabled={busy} className={`${BTN_SECONDARY} ${BTN_MD} sm:col-span-2`}>Extend Premium</button>}
              {u.plan !== "premium" && <button onClick={() => change.mutate("premium")} disabled={busy} className={`${BTN_PRIMARY} ${BTN_MD}`}>Upgrade to Premium</button>}
              {/* It sets the balance to the plan's full amount, so it is only
                  for a balance below that. */}
              <button onClick={() => change.mutate("refill")} disabled={busy || u.credits_remaining >= u.credits_allotment} className={`${BTN_SECONDARY} ${BTN_MD}`}>Refill credits</button>
              {u.plan === "premium" && <button onClick={() => setSure(true)} disabled={busy} className={`${BTN_SECONDARY} ${BTN_MD}`}>Downgrade to Free</button>}
            </div>
          )}
        </div>
      </SheetBody>
    </Sheet>
  );
}
