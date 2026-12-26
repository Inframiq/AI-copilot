"use client";
import { useQuery } from "@tanstack/react-query";
import { Star } from "@phosphor-icons/react";
import type { FeedbackAdmin } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { PANEL } from "@/components/ui/controls";
import { changedAt } from "./changes";
import { Initials, Nothing, TabHeader } from "./parts";

export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} of 5 stars`} className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={16} weight="fill" className={n <= rating ? "text-[#e08a1e]" : "text-surface-container-high"} />
      ))}
    </span>
  );
}

/** What people said, the newest first, beside how they rated it in all. */
export function FeedbackTab({ denied }: { denied: React.ReactNode }) {
  const { data, isLoading, error } = useQuery<FeedbackAdmin[]>({
    queryKey: ["feedback-admin"],
    queryFn: () => apiClient.getFeedback(),
    retry: false,
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;
  const all = data ?? [];
  const average = all.length ? all.reduce((n, f) => n + f.rating, 0) / all.length : 0;

  return (
    <>
      <TabHeader title="Feedback" note={isLoading ? "Loading..." : error ? "Feedback could not be loaded. Reload to try again." : undefined} />
      {data && all.length === 0 && <Nothing>No feedback submitted yet.</Nothing>}
      {all.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
          <section aria-label="Ratings" className={`${PANEL} flex gap-lg p-md max-lg:items-center sm:p-lg lg:sticky lg:top-lg lg:flex-col`}>
            <div className="shrink-0">
              <p className="font-display text-[44px] font-semibold leading-none tracking-[-0.03em] tabular text-on-surface sm:text-[56px]">{average.toFixed(1)}</p>
              <p className="mt-2 text-label-sm font-normal text-on-surface-variant">from {all.length} rating{all.length === 1 ? "" : "s"}</p>
            </div>
            <ul className="flex min-w-0 flex-1 flex-col gap-1.5 lg:w-full">
              {[5, 4, 3, 2, 1].map((n) => {
                const count = all.filter((f) => f.rating === n).length;
                return (
                  <li key={n} className="flex items-center gap-sm text-label-sm font-normal tabular text-on-surface-variant">
                    <span className="w-3">{n}</span>
                    <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-surface-container">
                      <span className="block h-full rounded-full bg-[#e08a1e]" style={{ width: `${(count / all.length) * 100}%` }} />
                    </span>
                    <span className="w-6 text-right text-on-surface">{count}</span>
                  </li>
                );
              })}
            </ul>
          </section>
          <ul className={`${PANEL} divide-y divide-line`}>
            {all.map((f) => (
              <li key={f.id} className="flex flex-col gap-sm p-md sm:px-lg">
                <div className="flex items-center justify-between gap-sm">
                  <Stars rating={f.rating} />
                  <span className="text-label-sm font-normal text-on-surface-variant">{changedAt(f.created_at)}</span>
                </div>
                <p className={`whitespace-pre-wrap text-body-lg [overflow-wrap:anywhere] ${f.comment ? "text-on-surface" : "text-on-surface-variant"}`}>{f.comment ?? "Rating only"}</p>
                <div className="flex min-w-0 items-center gap-sm text-label-sm font-normal text-on-surface-variant">
                  <Initials name={f.name} email={f.email} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-on-surface">{f.name ?? f.email ?? "Deleted account"}</span>
                    <span className="block truncate">{f.name && f.email}{f.page && `${f.name && f.email ? " · " : ""}from ${f.page}`}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
