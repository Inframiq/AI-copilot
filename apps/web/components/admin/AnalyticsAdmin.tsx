"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AnalyticsAdmin, AnalyticsActionTotal } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";

/** Every AI action, in the order shown. An action not listed still shows, last. */
export const ACTION_LABELS: Record<string, string> = {
  tailor: "Résumés tailored",
  cover_letter: "Cover letters",
  generate_resume: "Résumés generated",
  analyze: "JD analyses",
  prep_questions: "Interview question sets",
  followup_answer: "Follow-up answers",
  write_summary: "Summaries written",
  rewrite_bullet: "Points rewritten",
  restructure_notes: "Notes tidied",
  parse_resume: "Uploads parsed",
};

const RANGES: { days: number; label: string }[] = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 0, label: "All" },
];

/** USD to the cent, or to a hundredth of a cent under a dollar. */
export const usd = (n: number) => `$${n >= 1 ? n.toFixed(2) : n.toFixed(4)}`;

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function rows(data: AnalyticsAdmin): AnalyticsActionTotal[] {
  const got = new Map(data.actions.map((a) => [a.action, a]));
  const known = Object.keys(ACTION_LABELS).map(
    (action) => got.get(action) ?? { action, delivered: 0, failed: 0, cost_usd: 0, priced: 0 },
  );
  return [...known, ...data.actions.filter((a) => !(a.action in ACTION_LABELS))];
}

/**
 * How many AI results were made (the user, 2026-12-09: "how many is very
 * important"). Delivered: the user got the result. Failed: charged, then
 * refunded because nothing came back; the AI call was still paid for.
 */
export function AnalyticsTab({ denied }: { denied: React.ReactNode }) {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery<AnalyticsAdmin>({
    queryKey: ["analytics-admin", days],
    queryFn: () => apiClient.getAnalyticsAdmin(days),
    retry: false,
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;

  const count = (action: string) => data?.actions.find((a) => a.action === action);
  const total = data?.actions.reduce((n, a) => n + a.delivered, 0) ?? 0;
  const failed = data?.actions.reduce((n, a) => n + a.failed, 0) ?? 0;
  // Parsing: the one count shown with its money (the user, 2026-12-10).
  const parse = count("parse_resume");
  const parseRuns = (parse?.delivered ?? 0) + (parse?.failed ?? 0);
  const unpriced = parseRuns - (parse?.priced ?? 0);
  const tiles: { label: string; value: string | number; note: string; money?: string }[] = [
    { label: "Résumés tailored", value: count("tailor")?.delivered ?? 0, note: `${count("tailor")?.failed ?? 0} failed` },
    { label: "Cover letters", value: count("cover_letter")?.delivered ?? 0, note: `${count("cover_letter")?.failed ?? 0} failed` },
    {
      label: "Uploads parsed",
      value: parse?.delivered ?? 0,
      money: `${usd(parse?.cost_usd ?? 0)} spent`,
      note: `${parse?.failed ?? 0} failed${unpriced > 0 ? ` · ${unpriced} before costs were recorded` : ""}`,
    },
    { label: "All AI results", value: total, note: `${failed} failed` },
  ];

  // One row per day: tailored, everything else delivered, failed.
  const days_ = new Map<string, { tailored: number; other: number; failed: number }>();
  for (const d of data?.by_day ?? []) {
    const row = days_.get(d.day) ?? { tailored: 0, other: 0, failed: 0 };
    if (d.action === "tailor") row.tailored += d.delivered;
    else row.other += d.delivered;
    row.failed += d.failed;
    days_.set(d.day, row);
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div role="group" aria-label="Period" className="inline-flex rounded-lg border border-outline-variant/30 p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.days}
              onClick={() => setDays(r.days)}
              aria-pressed={days === r.days}
              className={`px-md py-xs rounded-md text-label-sm font-semibold transition-colors ${
                days === r.days ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <p className="text-label-sm text-on-surface-variant">
          {isLoading
            ? "Loading..."
            : data?.since
              ? `Counted from ${dayLabel(data.since)}. Days in India time.`
              : "Nothing counted yet."}
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-sm">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-sm sm:p-md flex flex-col gap-xs min-w-0">
            <span className="text-label-sm text-on-surface-variant truncate">{t.label}</span>
            <span className="text-title-lg font-semibold text-on-surface tabular-nums">{t.value}</span>
            {t.money && (
              <span data-testid="parse-cost" className="text-label-md font-semibold text-primary tabular-nums">{t.money}</span>
            )}
            <span className="text-label-sm text-on-surface-variant">{t.note}</span>
          </div>
        ))}
      </div>

      <p className="text-label-sm text-on-surface-variant">
        Failed: charged, then refunded because nothing came back. The AI call was still paid for, and counts in what parsing spent (list prices).
      </p>

      {data && (
        <section className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest overflow-hidden">
          <h2 className="px-md pt-md pb-sm text-label-md font-semibold text-on-surface">By action</h2>
          <table className="w-full text-body-sm">
            <thead>
              <tr className="text-label-sm text-on-surface-variant border-b border-outline-variant/20">
                <th className="text-left font-semibold px-md py-xs">Action</th>
                <th className="text-right font-semibold px-md py-xs">Delivered</th>
                <th className="text-right font-semibold px-md py-xs">Failed</th>
              </tr>
            </thead>
            <tbody>
              {rows(data).map((a) => (
                <tr key={a.action} className={`border-b border-outline-variant/10 last:border-0 ${a.delivered + a.failed === 0 ? "text-on-surface-variant/60" : "text-on-surface"}`}>
                  <td className="px-md py-xs">{ACTION_LABELS[a.action] ?? a.action}</td>
                  <td className="px-md py-xs text-right tabular-nums">{a.delivered}</td>
                  <td className={`px-md py-xs text-right tabular-nums ${a.failed > 0 ? "text-error" : ""}`}>{a.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {days_.size > 0 && (
        <section className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest overflow-hidden">
          <h2 className="px-md pt-md pb-sm text-label-md font-semibold text-on-surface">By day</h2>
          <table className="w-full text-body-sm">
            <thead>
              <tr className="text-label-sm text-on-surface-variant border-b border-outline-variant/20">
                <th className="text-left font-semibold px-md py-xs">Day</th>
                <th className="text-right font-semibold px-md py-xs">Tailored</th>
                <th className="text-right font-semibold px-md py-xs">Other</th>
                <th className="text-right font-semibold px-md py-xs">Failed</th>
              </tr>
            </thead>
            <tbody>
              {[...days_].map(([day, r]) => (
                <tr key={day} className="border-b border-outline-variant/10 last:border-0 text-on-surface">
                  <td className="px-md py-xs whitespace-nowrap">{dayLabel(day)}</td>
                  <td className="px-md py-xs text-right tabular-nums">{r.tailored}</td>
                  <td className="px-md py-xs text-right tabular-nums">{r.other}</td>
                  <td className={`px-md py-xs text-right tabular-nums ${r.failed > 0 ? "text-error" : ""}`}>{r.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
