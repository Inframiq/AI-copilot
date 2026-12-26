"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle } from "@phosphor-icons/react";
import type { AdminUser, AnalyticsAdmin, DeletionRequestAdmin, FeedbackAdmin } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { FOCUS_RING } from "@/lib/focus";
import { SectionTitle } from "@/components/dashboard/SectionTitle";
import { BTN_QUIET, BTN_SM, PANEL } from "@/components/ui/controls";
import { usd } from "./AnalyticsAdmin";
import { todayInIndia } from "./DayRangeSheet";
import { Stars } from "./FeedbackAdmin";
import { useDuplicatePayments, useSupportRequestsAdmin } from "./SupportAdmin";
import type { Tab } from "./AdminShell";
import { changeLabel, changedAt } from "./changes";
import { dayBars, daysBefore, indiaDay } from "./days";
import { DayBars, Figure, Initials } from "./parts";

export function useDeletionRequests() {
  return useQuery<DeletionRequestAdmin[]>({
    queryKey: ["deletion-requests-admin"],
    queryFn: () => apiClient.getDeletionRequests(),
    retry: false,
  });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "5 hours", "3 days": how long the oldest has waited. */
function waited(since: string[]): string {
  const hours = Math.floor((Date.now() - Math.min(...since.map((s) => new Date(s).getTime()))) / 3_600_000);
  if (hours < 1) return "under an hour";
  return hours < 48 ? plural(hours, "hour") : plural(Math.floor(hours / 24), "day");
}

/** Where Admin opens: what waits for an admin, then how KripaX is doing. */
export function OverviewTab({ onTab }: { onTab: (tab: Tab) => void }) {
  const users = useQuery<AdminUser[]>({ queryKey: ["admin-users"], queryFn: () => apiClient.getAdminUsers(), retry: false });
  const month = { days: 30 };
  // The Analytics tab's own 30 days: opening it after this loads nothing.
  const use = useQuery<AnalyticsAdmin>({ queryKey: ["analytics-admin", month], queryFn: () => apiClient.getAnalyticsAdmin(month), retry: false });
  const feedback = useQuery<FeedbackAdmin[]>({ queryKey: ["feedback-admin"], queryFn: () => apiClient.getFeedback(), retry: false });
  const support = useSupportRequestsAdmin();
  const refunds = useDuplicatePayments();
  const deletion = useDeletionRequests();

  const waitingFor = [
    {
      tab: "charged-twice" as const,
      since: refunds.data?.filter((d) => !d.resolved_at).map((d) => d.detected_at) ?? [],
      what: (n: number) => `${plural(n, "payment")} to refund`,
    },
    {
      tab: "support" as const,
      since: support.data?.filter((r) => r.status === "open").map((r) => r.created_at) ?? [],
      what: (n: number) => `${plural(n, "support request")} to answer`,
    },
    {
      tab: "deletion" as const,
      since: deletion.data?.filter((r) => r.status === "open").map((r) => r.created_at) ?? [],
      what: (n: number) => `${plural(n, "deletion request")} open`,
    },
  ].filter((w) => w.since.length > 0);
  const total = waitingFor.reduce((n, w) => n + w.since.length, 0);
  const lists = [support, refunds, deletion];
  const unread = lists.some((q) => q.isError);
  const reading = !unread && lists.some((q) => q.isLoading);

  const today = todayInIndia();
  const from = daysBefore(today, 29);
  const joined = new Map<string, number>();
  for (const u of users.data ?? []) if (u.created_at) joined.set(indiaDay(u.created_at), (joined.get(indiaDay(u.created_at)) ?? 0) + 1);
  const newBars = dayBars(joined, from, today);
  const costBars = dayBars(new Map((use.data?.usage_by_day ?? []).map((d) => [d.day, d.cost_usd])), from, today);
  const everyone = users.data?.length ?? 0;
  const paid = users.data?.filter((u) => u.plan === "premium" && u.paid).length ?? 0;
  const byHand = users.data?.filter((u) => u.plan === "premium" && !u.paid).length ?? 0;
  const lastWeek = newBars.slice(-7).reduce((n, b) => n + b.value, 0);
  /** A number that wasn't loaded never shows as a zero. */
  const shown = (q: { data?: unknown; isError: boolean }, value: string | number) => (q.data ? value : q.isError ? "?" : "-");
  const rated = feedback.data ?? [];

  return (
    <>
      <section aria-labelledby="waiting-title" className="pr-stage flex flex-col gap-lg rounded-2xl p-md text-white sm:p-xl lg:flex-row lg:items-center lg:justify-between lg:gap-xl">
        <div className="lg:max-w-[42%]">
          <h1 id="waiting-title" className="text-balance font-display text-[30px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[40px]">
            {reading ? "Overview" : total > 0 ? `${plural(total, "thing")} to do` : unread ? "Some lists didn't load" : "Nothing to do"}
          </h1>
          <p className="mt-sm text-body-md text-white/80">
            {reading
              ? "Loading..."
              : unread
                ? "Refunds, support or deletion requests could not be loaded. Reload to try again."
                : total > 0
                  ? "Refunds first, then replies."
                  : "No refunds, support requests or deletion requests are waiting."}
          </p>
        </div>
        {waitingFor.length > 0 ? (
          <ul className="flex min-w-0 flex-1 flex-col gap-sm lg:max-w-[520px]">
            {waitingFor.map((w) => (
              <li key={w.tab}>
                <button
                  onClick={() => onTab(w.tab)}
                  className={`group flex min-h-16 w-full items-center justify-between gap-md rounded-xl bg-white px-md py-sm text-left text-[#0b1f5c] transition-colors hover:bg-[#e8edff] ${FOCUS_RING}`}
                >
                  <span className="min-w-0">
                    <span className="block text-body-lg font-semibold">{w.what(w.since.length)}</span>
                    <span className="block text-label-sm font-normal text-[#0b1f5c]/70">
                      {w.since.length > 1 ? "Oldest waiting" : "Waiting"} {waited(w.since)}
                    </span>
                  </span>
                  <ArrowRight size={18} weight="bold" className="shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          !reading && !unread && <CheckCircle aria-hidden size={72} weight="duotone" className="shrink-0 text-white/80 max-lg:hidden" />
        )}
      </section>

      <section aria-label="Key figures" className={`${PANEL} grid grid-cols-2 gap-y-lg p-md text-on-surface sm:p-lg lg:grid-cols-4 lg:divide-x lg:divide-line lg:[&>*]:px-lg lg:[&>*:first-child]:pl-0`}>
        <Figure label="Accounts" value={shown(users, everyone)} note={shown(users, `${lastWeek} new in 7 days`)} />
        <Figure label="Paid" value={shown(users, paid)} note={shown(users, everyone ? `${((paid / everyone) * 100).toFixed(1)}% of accounts` : "No accounts yet")} />
        <Figure label="Premium by hand" value={shown(users, byHand)} note="Given by an admin" />
        <Figure label="AI cost, 30 days" value={shown(use, usd(use.data?.total?.cost_usd ?? 0))} note={shown(use, `${usd(costBars.at(-1)?.value ?? 0)} today`)} />
      </section>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <section aria-labelledby="new-users" className={`${PANEL} min-w-0 p-md sm:p-lg`}>
          <SectionTitle id="new-users" info="Accounts created each day, the last 30 days in India time. Accounts deleted since are not counted.">New users</SectionTitle>
          {users.data ? <DayBars bars={newBars} show={(n) => plural(n, "new user")} name="New users a day" /> : <Unloaded q={users} />}
        </section>
        <section aria-labelledby="ai-cost" className={`${PANEL} min-w-0 p-md sm:p-lg`}>
          <SectionTitle id="ai-cost" info="What AI calls cost each day, in US dollars at list prices. Use by deleted accounts is not counted.">AI cost</SectionTitle>
          {use.data ? <DayBars bars={costBars} show={usd} name="AI cost a day" /> : <Unloaded q={use} />}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-lg md:grid-cols-2 md:gap-3">
        <section aria-labelledby="latest-changes" className="min-w-0">
          <SectionTitle id="latest-changes" aside={<button onClick={() => onTab("users")} className={`${BTN_QUIET} ${BTN_SM}`}>All users</button>}>Latest changes</SectionTitle>
          <ul className={`${PANEL} divide-y divide-line overflow-hidden`}>
            {(users.data ?? []).slice(0, 6).map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-md py-3">
                <Initials name={u.name} email={u.email} strong={u.plan === "premium" && u.paid} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label-md font-semibold text-on-surface">{u.name ?? u.email ?? "User"}</span>
                  <span className="block truncate text-label-sm font-normal text-on-surface-variant">{u.last_change ? changeLabel(u.last_change) : "No change yet"}</span>
                </span>
                {u.last_change_at && <span className="shrink-0 text-label-sm font-normal text-on-surface-variant">{changedAt(u.last_change_at)}</span>}
              </li>
            ))}
            {!users.data?.length && <li className="p-md"><Unloaded q={users} none="No accounts yet." /></li>}
          </ul>
        </section>
        <section aria-labelledby="latest-feedback" className="min-w-0">
          <SectionTitle id="latest-feedback" aside={<button onClick={() => onTab("feedback")} className={`${BTN_QUIET} ${BTN_SM}`}>All feedback</button>}>Latest feedback</SectionTitle>
          <ul className={`${PANEL} divide-y divide-line overflow-hidden`}>
            {rated.slice(0, 4).map((f) => (
              <li key={f.id} className="flex flex-col gap-1 px-md py-3">
                <span className="flex items-center justify-between gap-sm">
                  <Stars rating={f.rating} />
                  <span className="text-label-sm font-normal text-on-surface-variant">{changedAt(f.created_at)}</span>
                </span>
                <span className={`line-clamp-2 text-body-md [overflow-wrap:anywhere] ${f.comment ? "text-on-surface" : "text-on-surface-variant"}`}>{f.comment ?? "Rating only"}</span>
              </li>
            ))}
            {rated.length === 0 && <li className="p-md"><Unloaded q={feedback} none="No feedback yet." /></li>}
          </ul>
        </section>
      </div>
    </>
  );
}

function Unloaded({ q, none = "" }: { q: { isError: boolean; isLoading: boolean; refetch: () => unknown }; none?: string }) {
  if (q.isLoading) return <div aria-hidden className="skeleton h-36 rounded-xl" />;
  if (!q.isError) return <p className="text-body-md text-on-surface-variant">{none}</p>;
  return (
    <p className="flex items-center gap-sm text-body-md text-error">
      This could not be loaded.
      <button onClick={() => void q.refetch()} className={`${BTN_QUIET} ${BTN_SM}`}>Try again</button>
    </p>
  );
}
