"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { settled, usePageReady } from "@/lib/reveal";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { apiClient } from "@/lib/api-client";
import { useTailoringStore } from "@/stores/tailoring-store";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { CalendarScene, FunnelScene, TrendScene } from "@/components/ui/empty-scenes";
import { PANEL, ROW } from "@/components/ui/controls";
import { ScoreMeter } from "@/components/ui/ScoreMeter";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import type { JobDescription } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";

// ATS scores live on the JD (each JD's latest completed tailoring session),
// not on Resume — a resume has no single score, since it can be tailored
// against many JDs with different results. See JobDescription.ats_score.
function buildAtsTrend(jds: JobDescription[]) {
  if (jds.length === 0) return [];
  const scored = jds
    .filter((jd) => jd.ats_score != null)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  if (scored.length === 0) return [];
  const byMonth: Record<string, number[]> = {};
  scored.forEach((jd) => {
    const key = new Date(jd.created_at).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    byMonth[key] = [...(byMonth[key] || []), jd.ats_score!];
  });
  return Object.entries(byMonth)
    .slice(-6)
    .map(([label, scores]) => ({ label: label.split(" ")[0], score: Math.max(...scores) }));
}

function buildWeeklyApps(jds: JobDescription[]) {
  const now = Date.now();
  const weeks = Array.from({ length: 6 }, (_, i) => ({
    week: i === 0 ? "This wk" : `${i}w ago`,
    count: 0,
  })).reverse();
  jds.forEach((jd) => {
    const daysAgo = Math.floor((now - new Date(jd.created_at).getTime()) / (24 * 60 * 60 * 1000));
    const weekIdx = Math.floor(daysAgo / 7);
    if (weekIdx < 6) weeks[5 - weekIdx].count++;
  });
  return weeks;
}

export default function AnalyticsPage() {
  const sessionId = useTailoringStore((s) => s.sessionId);

  // The Dashboard's count of résumés made, deleted ones included
  // (GET /resumes/made); under ["resumes"], so saves and deletes refresh it.
  const madeQuery = useQuery({
    queryKey: ["resumes", "made"],
    queryFn: () => apiClient.getResumesMade(),
  });
  const made = madeQuery.data;
  const jdsQuery = useQuery<JobDescription[]>({
    queryKey: ["jds"],
    queryFn: () => apiClient.getJds(),
  });
  const jds = jdsQuery.data ?? [];
  // Every figure and chart and the shell appear together (lib/reveal).
  const ready = usePageReady(settled(madeQuery, jdsQuery));

  const scoredJds = jds.filter((jd) => jd.ats_score != null);
  const avgAts =
    scoredJds.length > 0
      ? Math.round(scoredJds.reduce((sum, jd) => sum + (jd.ats_score ?? 0), 0) / scoredJds.length)
      : null;
  const topAts =
    scoredJds.length > 0
      ? Math.max(...scoredJds.map((jd) => jd.ats_score ?? 0))
      : null;

  const atsTrend = buildAtsTrend(jds);
  const weeklyApps = buildWeeklyApps(jds);
  const maxApps = Math.max(...weeklyApps.map((w) => w.count), 1);

  const reachedInterview = jds.filter((jd) =>
    ["interview", "final_round", "offer", "accepted"].includes(jd.status)
  ).length;
  const reachedFinalRound = jds.filter((jd) => ["final_round", "offer", "accepted"].includes(jd.status)).length;
  const reachedOffer = jds.filter((jd) => ["offer", "accepted"].includes(jd.status)).length;

  const funnel = [
    { stage: "Applied", count: jds.length },
    // Our own keyword-match score, not a real screening result: nobody knows
    // whether an employer's system passed you, so the label mustn't say so.
    { stage: "Strong match", count: jds.filter((jd) => (jd.ats_score ?? 0) >= 70).length },
    { stage: "Interview", count: reachedInterview },
    { stage: "Final Round", count: reachedFinalRound },
    { stage: "Offer", count: reachedOffer },
  ];

  const funnelMax = funnel[0].count > 0 ? funnel[0].count : 1;

  const header = (
    <PageHeader
      title="Analytics"
      description="Track your career search performance and optimize your strategy."
    />
  );

  if (!ready) {
    return (
      <Page>
        {header}
        <div aria-hidden className="skeleton h-24 rounded-2xl" />
        <div className="grid grid-cols-1 gap-section md:grid-cols-2 md:gap-3">
          <SkeletonCard lines={6} className="min-w-0" />
          <SkeletonCard lines={6} className="min-w-0" />
        </div>
      </Page>
    );
  }

  const figures = [
    {
      label: "Resumes Made",
      tooltip: "Every resume you've built in Resume Builder or tailored to a job, including ones you've since deleted. Uploads aren't counted, and resumes deleted before 8 Dec 2026 aren't on record.",
      value: made?.total ? made.total : "-",
    },
    {
      label: "Best ATS Score",
      tooltip: "The highest ATS compatibility score across every job description you've tailored a resume to.",
      value: topAts != null && topAts > 0 ? `${topAts}%` : "-",
    },
    {
      label: "Avg ATS Score",
      tooltip: "The average ATS score across all your scored job descriptions.",
      value: avgAts != null && avgAts > 0 ? `${avgAts}%` : "-",
    },
    {
      label: "JDs Analyzed",
      tooltip: "How many job descriptions you've run through JD Analyzer in total.",
      value: jds.length > 0 ? jds.length : "-",
    },
  ];

  return (
    <Page>
      {header}

      {/* The hairlines between the figures are the panel showing through. */}
      <dl className={`${PANEL} grid grid-cols-2 gap-px overflow-hidden bg-line! lg:grid-cols-4`}>
        {figures.map(({ label, tooltip, value }) => (
          <div key={label} className="flex flex-col gap-xs bg-surface-container-lowest p-md sm:p-lg">
            <dt className="flex items-center gap-xs text-label-md font-normal text-on-surface-variant">
              {label}
              <InfoTooltip text={tooltip} />
            </dt>
            <dd className="font-display text-headline-xl tabular text-on-surface">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 gap-section md:grid-cols-2 md:gap-3">
        <Panel
          title="ATS Score Trend"
          info="Your best ATS score per month, from job descriptions you've tailored a resume against - the last 6 months with data."
          aside="Best per month"
        >
          {atsTrend.length > 0 ? (
            <>
              <Columns max={100} data={atsTrend.map(({ label, score }) => ({ key: label, label, value: score, text: `${score}%` }))} />
              {atsTrend.length === 1 && (
                <p className="mt-sm text-caption font-normal text-on-surface-variant">
                  A column is added for each month with a tailored resume.
                </p>
              )}
            </>
          ) : (
            <EmptyStage small scene={<TrendScene />} tone="sky" title="No score data yet">
              Tailor a resume to see trends
            </EmptyStage>
          )}
        </Panel>

        <Panel
          title="Applications per Week"
          info="How many job descriptions you analyzed each week, over the last 6 weeks."
          aside="Last 6 weeks"
        >
          {jds.length > 0 ? (
            <Columns
              max={maxApps}
              data={weeklyApps.map(({ week, count }) => ({
                key: week,
                value: count,
                text: String(count),
                label: (
                  <>
                    <span className="sm:hidden">{week === "This wk" ? "Now" : week.replace(" ago", "")}</span>
                    <span className="hidden sm:inline">{week}</span>
                  </>
                ),
              }))}
            />
          ) : (
            <EmptyStage small scene={<CalendarScene />} tone="mint" title="No applications tracked yet">
              Analyze your first JD to start tracking
            </EmptyStage>
          )}
        </Panel>
      </div>

      <Panel
        title="Application Funnel"
        info="How your applications progress: Applied is every JD analyzed, Strong match is those our match score rates 70% or higher (an estimate, not an employer's screening result), and Interview/Final Round/Offer reflect the status you've set on each JD."
      >
        {jds.length > 0 || sessionId ? (
          <ul className="flex flex-col gap-3">
            {funnel.map(({ stage, count }) => {
              const pct = Math.round((count / funnelMax) * 100);
              return (
                <li key={stage} className="grid grid-cols-[6rem_minmax(0,1fr)_5rem] items-center gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_6rem]">
                  <span className="text-label-md font-normal text-on-surface">{stage}</span>
                  <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-surface-container">
                    <span className="block h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="flex items-baseline justify-end gap-sm tabular">
                    <span className="text-label-md font-semibold text-on-surface">{count}</span>
                    <span className="w-10 text-right text-label-sm font-normal text-on-surface-variant">{pct}%</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyStage scene={<FunnelScene />} tone="stone" title="No funnel data yet">
            Start tracking applications by analyzing JDs
          </EmptyStage>
        )}
      </Panel>

      {/* JD Match Scores — one row per job description, since ATS score is a
          property of "this resume against that job", not of a resume file. */}
      {jds.length > 0 && (
        <Panel
          flush
          title="JD Match Scores"
          info="Every job description you've analyzed, with its ATS score - the match between your tailored resume and that specific job."
          aside="ATS Score"
        >
          <ul className="divide-y divide-line">
            {jds.map((jd) => (
              <li key={jd.id}>
                <Link href={`/jd/${jd.id}`} className={`flex min-h-[60px] items-center gap-3 px-md py-sm sm:px-lg ${ROW}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label-md text-on-surface">{jd.title}</span>
                    <span className="block truncate text-caption font-normal text-on-surface-variant">
                      {jd.company_name && `${jd.company_name} · `}
                      {formatDate(jd.created_at)}
                    </span>
                  </span>
                  {jd.ats_score != null ? (
                    <ScoreMeter score={jd.ats_score} />
                  ) : (
                    <span className="text-label-sm font-normal text-on-surface-variant">Not scored</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </Page>
  );
}

/**
 * A few columns on one baseline, each with its value above it. Nothing is
 * drawn for a zero: an empty track read as a full column of something.
 * Always six slots wide, so one month of scores isn't a slab.
 */
function Columns({ data, max }: {
  data: { key: string; label: React.ReactNode; value: number; text: string }[];
  max: number;
}) {
  return (
    <ul className="grid grid-cols-6 gap-xs sm:gap-sm">
      {data.map(({ key, label, value, text }) => (
        <li key={key} className="flex min-w-0 flex-col items-center">
          <span className="flex h-40 w-full flex-col items-center justify-end gap-xs border-b border-outline-variant">
            <span className={`text-label-sm tabular ${value > 0 ? "font-semibold text-on-surface" : "font-normal text-on-surface-variant"}`}>{text}</span>
            <span
              aria-hidden
              className="w-full max-w-9 rounded-t-[4px] bg-primary transition-[height] duration-700"
              // 132px: the plot's height less the value above it.
              style={{ height: Math.round((Math.min(value, max) / max) * 132) }}
            />
          </span>
          <span className="pt-sm text-center text-caption font-normal text-on-surface-variant">{label}</span>
        </li>
      ))}
    </ul>
  );
}
