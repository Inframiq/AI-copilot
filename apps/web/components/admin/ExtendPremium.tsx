"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { AdminUser } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { Sheet, SheetBody } from "@/components/ui/Sheet";

const MAX_DAYS = 30; // the API's limit (PremiumExtendIn)
const DAY_MS = 24 * 60 * 60 * 1000;

export const endDate = (at: string | number) =>
  new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** A paid period still running: the only kind days can be added to. */
export function canExtend(u: AdminUser): boolean {
  return u.paid === true && u.current_period_end !== null && new Date(u.current_period_end).getTime() > Date.now();
}

/**
 * Adds days to a customer's paid Premium for time lost to an outage, as the
 * Terms promise (Section 1). Only the end date moves. The end date on screen
 * goes with the request, so the days can't be added twice.
 */
export function ExtendPremiumSheet({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [days, setDays] = useState("1");
  const count = /^\d+$/.test(days.trim()) ? Number(days) : 0;
  const valid = count >= 1 && count <= MAX_DAYS;
  const endsAt = user.current_period_end as string;

  const extend = useMutation({
    mutationFn: () => apiClient.extendUserPremium(user.id, count, endsAt),
    onSuccess: (updated) => {
      queryClient.setQueryData<AdminUser[]>(["admin-users"], (old) =>
        old?.map((u) => (u.id === updated.id ? updated : u)),
      );
      onClose();
    },
    // Refused, or no answer (it may have been saved): show the date as it is now.
    onError: () => void queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  return (
    <Sheet labelledBy="extend-title" onClose={onClose} dismissible={!extend.isPending}>
      <SheetBody>
        <form
          className="flex flex-col gap-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !extend.isPending) extend.mutate();
          }}
        >
          <div className="pr-xl">
            <h2 id="extend-title" className="text-headline-md text-on-surface">Extend Premium</h2>
            <p className="mt-xs text-body-sm text-on-surface-variant break-words">{user.email ?? user.name ?? user.id}</p>
          </div>
          <label className="flex flex-col gap-xs text-label-sm text-on-surface-variant">
            Days to add
            <input
              data-autofocus
              value={days}
              onChange={(e) => setDays(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              aria-describedby="extend-hint"
              aria-invalid={!valid}
              className="w-24 rounded-lg border border-outline-variant bg-surface-container-lowest px-sm py-sm text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </label>
          <p id="extend-hint" className={`text-body-sm ${valid ? "text-on-surface-variant" : "text-error"}`}>
            {valid
              ? "Round up to whole days. Credits and the payment stay as they are."
              : `Enter a whole number from 1 to ${MAX_DAYS}.`}
          </p>
          <dl className="grid grid-cols-2 gap-sm rounded-xl bg-surface-container-low px-md py-sm">
            <div>
              <dt className="text-label-sm text-on-surface-variant">Current end date</dt>
              <dd className="text-body-md text-on-surface">{endDate(endsAt)}</dd>
            </div>
            <div>
              <dt className="text-label-sm text-on-surface-variant">New end date</dt>
              <dd className="text-body-md font-semibold text-on-surface" data-testid="new-end">
                {valid ? endDate(new Date(endsAt).getTime() + count * DAY_MS) : "-"}
              </dd>
            </div>
          </dl>
          {extend.isError && (
            <p role="alert" className="text-body-sm text-error">
              {extend.error instanceof Error ? extend.error.message : "Could not save. Try again."}
            </p>
          )}
          <div className="flex gap-sm">
            <button
              type="button"
              onClick={onClose}
              disabled={extend.isPending}
              className="flex-1 rounded-xl border border-outline-variant py-sm text-label-md text-on-surface-variant hover:bg-surface-container-low disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!valid || extend.isPending}
              className="flex-1 rounded-xl bg-primary py-sm text-label-md font-semibold text-on-primary hover:opacity-90 disabled:opacity-50"
            >
              {extend.isPending ? "Saving..." : count === 1 ? "Add 1 day" : valid ? `Add ${count} days` : "Add days"}
            </button>
          </div>
        </form>
      </SheetBody>
    </Sheet>
  );
}
