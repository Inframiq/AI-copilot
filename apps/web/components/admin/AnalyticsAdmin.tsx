"use client";
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, PANEL, SEGMENTS, segment } from "@/components/ui/controls";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarBlank } from "@phosphor-icons/react";
import type {
  AdminUser,
  AnalyticsActionTotal,
  AnalyticsAdmin,
  AnalyticsModelUse,
  AnalyticsPeriod,
  AnalyticsUse,
} from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { dayBars, daysBefore } from "@/components/admin/days";
import { DayBars, Figure, TabHeader } from "@/components/admin/parts";
import { DayRangeSheet, dayLabel, rangeLabel, todayInIndia, type DayRange } from "@/components/admin/DayRangeSheet";

/** Every AI action, in the order shown. An action not listed still shows, last. */
export const ACTION_LABELS: Record<string, string> = {
  tailor: "Résumés tailored",
  tailor_basics: "Skills and headline only",
  tailor_new_points: "New points written",
  cover_letter: "Cover letters",
  generate_resume: "Résumés generated",
  analyze: "JD analyses",
  prep_questions: "Interview question sets",
  followup_answer: "Follow-up answers",
  write_summary: "Summaries written",
  rewrite_bullet: "Points rewritten",
  restructure_notes: "Notes tidied",
  parse_resume: "Uploads parsed",
  ats_check: "ATS checks",
  improve_resume: "Résumés improved",
};

const RANGES: { id: string; label: string; period: AnalyticsPeriod }[] = [
  { id: "hour", label: "Last hour", period: { hours: 1 } },
  { id: "today", label: "Today", period: { days: 1 } },
  { id: "week", label: "7 days", period: { days: 7 } },
  { id: "month", label: "30 days", period: { days: 30 } },
  { id: "all", label: "All", period: { days: 0 } },
];

/** The model sizes, always listed, so an unused one reads as unused. */
const FAMILIES = ["Luna", "Terra", "Sol"];
const WEB_SEARCH_MODEL = "web-search-call";
const USERS_SHOWN = 8;
const DAYS_SHOWN = 7;
const NO_USE: AnalyticsUse = { calls: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0 };

/** USD to the cent, or to a hundredth of a cent under a cent. */
export const usd = (n: number) => (n === 0 ? "$0" : `$${n.toFixed(n >= 0.01 ? 2 : 4)}`);
const exact = (n: number) => n.toLocaleString("en-US");
/** 950, 45.6K, 1.23M */
const short = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumSignificantDigits: 3 });

function actionRows(data: AnalyticsAdmin): AnalyticsActionTotal[] {
  const got = new Map(data.actions.map((a) => [a.action, a]));
  const known = Object.keys(ACTION_LABELS).map(
    (action) => got.get(action) ?? { action, delivered: 0, failed: 0, ...NO_USE },
  );
  return [...known, ...data.actions.filter((a) => !(a.action in ACTION_LABELS))];
}

const familyOf = (model: string) => FAMILIES.find((f) => model.toLowerCase().includes(`-${f.toLowerCase()}`));

interface ModelRow {
  name: string;
  detail: string;
  use: AnalyticsModelUse | null;
}

/** Luna, Terra, Sol (one row per version used), then every other model. */
function modelRows(models: AnalyticsModelUse[]): ModelRow[] {
  return [
    ...FAMILIES.flatMap((family): ModelRow[] => {
      const used = models.filter((m) => familyOf(m.model) === family);
      return used.length
        ? used.map((m) => ({ name: family, detail: m.model, use: m }))
        : [{ name: family, detail: "Not used", use: null }];
    }),
    ...models
      .filter((m) => !familyOf(m.model))
      .map((m) =>
        m.model === WEB_SEARCH_MODEL
          ? { name: "Web searches", detail: `${exact(m.searches)} made`, use: m }
          : { name: m.model || "Unnamed model", detail: "", use: m },
      ),
  ];
}

const TD = "px-0.5 2xs:max-sm:px-[3px] max-sm:text-label-sm first:pl-md last:pr-md sm:px-md sm:first:pl-lg sm:last:pr-lg py-2.5";
const NUM = `${TD} text-right tabular-nums whitespace-nowrap`;
const row = (used: boolean) =>
  `border-t border-line transition-colors hover:bg-surface-container-low ${used ? "text-on-surface" : "text-on-surface-variant/70"}`;

function TableCard({ title, columns, children }: { title: string; columns: string[]; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={`${PANEL} overflow-hidden`}>
      <h2 className="px-md pb-1 pt-md text-headline-md text-on-surface sm:px-lg sm:pt-lg">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-body-md">
          <thead>
            <tr className="text-label-sm text-on-surface-variant">
              {columns.map((c, i) => (
                <th key={c} scope="col" className={`${TD} font-medium whitespace-nowrap ${i ? "text-right" : "text-left"}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </section>
  );
}

/** The input, output and cost cells every table ends with. The bar is the
 * row's cost against the table's highest, so the dear ones stand out. */
function UseCells({ use, most }: { use: AnalyticsUse; most: number }) {
  return (
    <>
      <td className={NUM} title={exact(use.input_tokens)}>{short(use.input_tokens)}</td>
      <td className={NUM} title={exact(use.output_tokens)}>{short(use.output_tokens)}</td>
      <td className={`${NUM} font-semibold`} title={`$${use.cost_usd.toFixed(4)}`}>
        <span className="flex items-center justify-end gap-3">
          <span aria-hidden className="h-2 w-24 overflow-hidden rounded-full bg-surface-container max-md:hidden">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${most > 0 ? (use.cost_usd / most) * 100 : 0}%` }} />
          </span>
          <span className="sm:min-w-16">{usd(use.cost_usd)}</span>
        </span>
      </td>
    </>
  );
}

const mostOf = (uses: { cost_usd?: number }[]) => Math.max(0, ...uses.map((u) => u.cost_usd ?? 0));

/** A table's last row: the rest of its rows, on request. */
function More({ columns, open, onToggle, children }: { columns: number; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <tr className="border-t border-line">
      <td colSpan={columns} className="px-1 py-1.5 sm:px-3">
        <button onClick={onToggle} aria-expanded={open} className={`${BTN_QUIET} ${BTN_SM}`}>{open ? "Show fewer" : children}</button>
      </td>
    </tr>
  );
}

/**
 * What AI made and what it used: results per action (the user, 2026-12-09),
 * and tokens in and out with their cost, per model, account and day (the
 * user, 2026-12-17). Delivered: the user got the result. Failed: charged,
 * then refunded because nothing came back; the AI call was still paid for.
 */
export function AnalyticsTab({ denied }: { denied: React.ReactNode }) {
  const [range, setRange] = useState("month");
  const [custom, setCustom] = useState<DayRange | null>(null);
  const [picking, setPicking] = useState(false);
  const period: AnalyticsPeriod =
    range === "custom" && custom ? custom : (RANGES.find((r) => r.id === range) ?? RANGES[3]).period;

  const { data, isLoading, isPlaceholderData, error, refetch } = useQuery<AnalyticsAdmin>({
    queryKey: ["analytics-admin", period],
    queryFn: () => apiClient.getAnalyticsAdmin(period),
    retry: false,
    placeholderData: keepPreviousData,
    // The last hour moves on by itself.
    refetchInterval: range === "hour" ? 60_000 : false,
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;

  return (
    <>
      {picking && (
        <DayRangeSheet
          value={range === "custom" ? custom : null}
          min={data?.usage_since ?? data?.since ?? "2026-09-01"}
          max={todayInIndia()}
          onPick={(picked) => {
            setCustom(picked);
            setRange("custom");
          }}
          onClose={() => setPicking(false)}
        />
      )}
      <TabHeader
        title="Analytics"
        note={
          <p role="status">
            {isLoading || isPlaceholderData
              ? "Loading..."
              : range === "hour"
                ? "What AI made and what it cost. Updates every minute."
                : "What AI made and what it cost. Days in India time."}
          </p>
        }
      />
      <div className="flex flex-wrap items-center gap-sm">
        <div role="group" aria-label="Period" className={`${SEGMENTS} w-full sm:w-auto`}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              aria-pressed={range === r.id}
              className={`${segment(range === r.id)} max-sm:px-1`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setPicking(true)}
          aria-haspopup="dialog"
          className={`${range === "custom" ? BTN_PRIMARY : BTN_SECONDARY} ${BTN_SM}`}
        >
          <CalendarBlank size={16} />
          {range === "custom" && custom ? rangeLabel(custom) : "Custom"}
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-sm text-body-sm text-error">
          Analytics could not be loaded.
          <button onClick={() => void refetch()} className={`${BTN_QUIET} ${BTN_SM}`}>Try again</button>
        </div>
      )}
      {data && !error && (
        <div
          aria-busy={isPlaceholderData}
          className={`flex flex-col gap-3 transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}
        >
          <Figures data={data} showDays={range !== "hour"} days={drawnDays(data, range, custom)} />
        </div>
      )}
    </>
  );
}

/** The first and last day the chart draws for a period. */
function drawnDays(data: AnalyticsAdmin, range: string, custom: DayRange | null): DayRange {
  if (range === "custom" && custom) return custom;
  const used = (data.usage_by_day ?? []).map((d) => d.day).sort();
  const end = todayInIndia();
  const back = { today: 0, week: 6, month: 29 }[range];
  return { start: back === undefined ? (used[0] ?? end) : daysBefore(end, back), end };
}

function Figures({ data, showDays, days }: { data: AnalyticsAdmin; showDays: boolean; days: DayRange }) {
  const [everyDay, setEveryDay] = useState(false);
  const [unused, setUnused] = useState(false);
  const [everyUser, setEveryUser] = useState(false);
  // The Users tab's own list: the figures carry account ids only.
  const accounts = useQuery<AdminUser[]>({
    queryKey: ["admin-users"],
    queryFn: () => apiClient.getAdminUsers(),
    retry: false,
  });
  const who = new Map((accounts.data ?? []).map((u) => [u.id, u]));

  // The fallbacks matter only while a new page talks to an API that is
  // still being deployed.
  const total = data.total ?? NO_USE;
  const users = data.by_user ?? [];
  const count = (action: string) => data.actions.find((a) => a.action === action);
  const made = (action: string) => ({
    value: count(action)?.delivered ?? 0,
    note: `${count(action)?.failed ?? 0} failed`,
  });
  const delivered = data.actions.reduce((n, a) => n + a.delivered, 0);
  const failed = data.actions.reduce((n, a) => n + a.failed, 0);

  // One row per day: tailored, everything else delivered, failed, and use.
  const byDay = new Map<string, { tailored: number; other: number; failed: number; use: AnalyticsUse }>();
  const dayRow = (day: string) => {
    const found = byDay.get(day) ?? { tailored: 0, other: 0, failed: 0, use: NO_USE };
    byDay.set(day, found);
    return found;
  };
  for (const d of data.by_day) {
    const r = dayRow(d.day);
    if (d.action === "tailor") r.tailored += d.delivered;
    else r.other += d.delivered;
    r.failed += d.failed;
  }
  for (const u of data.usage_by_day ?? []) dayRow(u.day).use = u;
  const dayRows = [...byDay].sort(([a], [b]) => (a < b ? 1 : -1));
  const bars = showDays ? dayBars(new Map((data.usage_by_day ?? []).map((d) => [d.day, d.cost_usd])), days.start, days.end) : [];
  const models = modelRows(data.by_model ?? []);
  // The dearest first; the ones nobody used are behind a button.
  const actions = actionRows(data).sort((a, b) => (b.cost_usd ?? 0) - (a.cost_usd ?? 0));
  const ran = (a: AnalyticsActionTotal) => a.delivered + a.failed + (a.calls ?? 0) > 0;

  return (
    <>
      <section aria-label="Cost" className="pr-stage rounded-2xl p-md text-white sm:p-xl">
        <div className={`grid grid-cols-1 gap-lg ${bars.length > 1 ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:items-end lg:gap-xl" : ""}`}>
          <Figure big label="Cost" value={usd(total.cost_usd)} note="USD, list prices" />
          {bars.length > 1 && <DayBars onDark bars={bars} show={usd} name="Cost a day" className="h-32" />}
        </div>
        <div className="mt-lg grid grid-cols-2 gap-x-md gap-y-lg border-t border-white/20 pt-lg sm:grid-cols-3">
          <Figure label="Input tokens" value={short(total.input_tokens)} note={exact(total.input_tokens)} />
          <Figure label="Output tokens" value={short(total.output_tokens)} note={exact(total.output_tokens)} />
          <Figure label="AI calls" value={exact(total.calls)} note={`by ${users.length} ${users.length === 1 ? "user" : "users"}`} />
        </div>
      </section>

      <section aria-label="Results" className={`${PANEL} grid grid-cols-2 gap-x-md gap-y-lg p-md text-on-surface sm:p-lg md:grid-cols-4`}>
        <Figure label="All AI results" value={exact(delivered)} note={`${failed} failed`} />
        <Figure label="Résumés tailored" {...made("tailor")} />
        <Figure label="Cover letters" {...made("cover_letter")} />
        <Figure label="Uploads parsed" {...made("parse_resume")} />
      </section>

      <TableCard title="By model" columns={["Model", "Calls", "Input", "Output", "Cost"]}>
        {models.map((m) => (
          <tr key={`${m.name} ${m.detail}`} className={row(!!m.use)}>
            <td className={TD}>
              <span className="font-medium">{m.name}</span>
              {m.detail && (
                <span className={`block text-label-sm sm:ml-sm sm:inline ${m.use ? "text-on-surface-variant" : ""}`}>
                  {m.detail}
                </span>
              )}
            </td>
            <td className={NUM}>{exact(m.use?.calls ?? 0)}</td>
            <UseCells use={m.use ?? NO_USE} most={mostOf(data.by_model ?? [])} />
          </tr>
        ))}
      </TableCard>

      <TableCard title="By user" columns={["User", "Calls", "Input", "Output", "Cost"]}>
        {users.length === 0 && (
          <tr>
            <td colSpan={5} className={`${TD} text-on-surface-variant`}>No AI calls in this period.</td>
          </tr>
        )}
        {(everyUser ? users : users.slice(0, USERS_SHOWN)).map((u) => {
          const account = who.get(u.user_id);
          const email = account?.email ?? `Account ${u.user_id.slice(0, 8)}`;
          return (
            <tr key={u.user_id} className={row(true)}>
              {/* Takes the room the figures leave, and cuts a long address. */}
              <td className={`${TD} w-full max-w-0`}>
                <div className="truncate" title={email}>{account?.name ?? email}</div>
                {account?.name && (
                  <div className="truncate text-label-sm text-on-surface-variant" title={email}>{email}</div>
                )}
              </td>
              <td className={NUM}>{exact(u.calls)}</td>
              <UseCells use={u} most={mostOf(users)} />
            </tr>
          );
        })}
        {users.length > USERS_SHOWN && (
          <More columns={5} open={everyUser} onToggle={() => setEveryUser((v) => !v)}>Show all {users.length}</More>
        )}
      </TableCard>

      <TableCard title="By action" columns={["Action", "Delivered", "Failed", "Input", "Output", "Cost"]}>
        {(unused ? actions : actions.filter(ran)).map((a) => (
          <tr key={a.action} className={row(ran(a))}>
            <td className={TD}>{ACTION_LABELS[a.action] ?? a.action}</td>
            <td className={NUM}>{a.delivered}</td>
            <td className={`${NUM} ${a.failed > 0 ? "text-error" : ""}`}>{a.failed}</td>
            <UseCells use={{ ...NO_USE, ...a }} most={mostOf(actions)} />
          </tr>
        ))}
        {!actions.every(ran) && (
          <More columns={6} open={unused} onToggle={() => setUnused((v) => !v)}>
            Show {actions.filter((a) => !ran(a)).length} not used
          </More>
        )}
      </TableCard>

      {showDays && dayRows.length > 0 && (
        <TableCard title="By day" columns={["Day", "Tailored", "Other", "Failed", "Input", "Output", "Cost"]}>
          {(everyDay ? dayRows : dayRows.slice(0, DAYS_SHOWN)).map(([day, r]) => (
            <tr key={day} className={row(true)}>
              {/* The year gives way to the cost on a phone. */}
              <td className={`${TD} whitespace-nowrap`}>
                {dayLabel(day).slice(0, -5)}
                <span className="max-sm:hidden">{dayLabel(day).slice(-5)}</span>
              </td>
              <td className={NUM}>{r.tailored}</td>
              <td className={NUM}>{r.other}</td>
              <td className={`${NUM} ${r.failed > 0 ? "text-error" : ""}`}>{r.failed}</td>
              <UseCells use={r.use} most={mostOf(dayRows.map(([, d]) => d.use))} />
            </tr>
          ))}
          {dayRows.length > DAYS_SHOWN && (
            <More columns={7} open={everyDay} onToggle={() => setEveryDay((v) => !v)}>Show all {dayRows.length} days</More>
          )}
        </TableCard>
      )}

      <p className="max-w-[52rem] text-body-sm text-on-surface-variant">
        {data.usage_since && `Tokens on record from ${dayLabel(data.usage_since)}. `}
        {data.since && `Results counted from ${dayLabel(data.since)}. `}
        Failed: charged, then refunded because nothing came back; the AI call was still paid for. Tokens and cost of
        deleted accounts are not included.
      </p>
    </>
  );
}
