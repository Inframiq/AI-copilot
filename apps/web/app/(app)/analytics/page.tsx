"use client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  ChartLineUp,
  Briefcase,
  FileDashed,
  Brain,
  TrendUp,
  TrendDown,
  ArrowRight,
  Calendar,
} from "@phosphor-icons/react";
import { settled, usePageReady } from "@/lib/reveal";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { apiClient } from "@/lib/api-client";
import { useTailoringStore } from "@/stores/tailoring-store";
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
  const router = useRouter();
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
  const maxScore = 100;

  const reachedInterview = jds.filter((jd) =>
    ["interview", "final_round", "offer", "accepted"].includes(jd.status)
  ).length;
  const reachedFinalRound = jds.filter((jd) => ["final_round", "offer", "accepted"].includes(jd.status)).length;
  const reachedOffer = jds.filter((jd) => ["offer", "accepted"].includes(jd.status)).length;

  const funnel = [
    { stage: "Applied", count: jds.length, color: "bg-primary" },
    // Our own keyword-match score, not a real screening result: nobody knows
    // whether an employer's system passed you, so the label mustn't say so.
    { stage: "Strong match", count: jds.filter((jd) => (jd.ats_score ?? 0) >= 70).length, color: "bg-primary/75" },
    { stage: "Interview", count: reachedInterview, color: "bg-primary/55" },
    { stage: "Final Round", count: reachedFinalRound, color: "bg-primary/35" },
    { stage: "Offer", count: reachedOffer, color: "bg-primary/20" },
  ];

  const funnelMax = funnel[0].count > 0 ? funnel[0].count : 1;

  const header = (
    <section className="pt-xs sm:pt-lg sm:pb-md flex flex-row items-end justify-between gap-md">
      <div className="min-w-0">
        <h1 className="text-headline-xl text-on-surface font-bold mb-sm" style={{ letterSpacing: "-0.02em" }}>
          Analytics
        </h1>
        <p className="hidden sm:block text-body-lg text-on-surface-variant">
          Track your career search performance and optimize your strategy.
        </p>
      </div>
      <div className="shrink-0 flex items-center gap-xs sm:gap-sm text-label-sm text-on-surface-variant bg-surface-container-lowest border border-outline-variant/30 rounded-xl px-sm sm:px-md py-xs sm:py-sm">
        <Calendar size={16} />
        <span className="sm:hidden">6 weeks</span>
        <span className="hidden sm:inline">Last 6 weeks</span>
      </div>
    </section>
  );

  if (!ready) {
    return (
      <div className="w-full min-w-0 max-w-[1440px] mx-auto p-gutter pb-xxl flex flex-col gap-section">
        {header}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
          {[0, 1, 2, 3].map((k) => <SkeletonCard key={k} lines={1} className="min-w-0" />)}
        </div>
        <div className="grid grid-cols-2 gap-gutter">
          <SkeletonCard lines={6} className="min-w-0" />
          <SkeletonCard lines={6} className="min-w-0" />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-[1440px] mx-auto p-gutter pb-xxl flex flex-col gap-section">
      {/* Header */}
      {header}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
        {[
          {
            label: "Resumes Made",
            tooltip: "Every resume you've built in Resume Builder or tailored to a job, including ones you've since deleted. Uploads aren't counted, and resumes deleted before 8 Dec 2026 aren't on record.",
            value: made?.total ? made.total : "-",
            trend: null as null | "up" | "down",
            icon: FileDashed,
          },
          {
            label: "Best ATS Score",
            tooltip: "The highest ATS compatibility score across every job description you've tailored a resume to.",
            value: topAts != null && topAts > 0 ? `${topAts}%` : "-",
            trend: topAts != null && topAts > 0 ? ("up" as const) : null,
            icon: Brain,
          },
          {
            label: "Avg ATS Score",
            tooltip: "The average ATS score across all your scored job descriptions.",
            value: avgAts != null && avgAts > 0 ? `${avgAts}%` : "-",
            trend: null as null | "up" | "down",
            icon: ChartLineUp,
          },
          {
            label: "JDs Analyzed",
            tooltip: "How many job descriptions you've run through JD Analyzer in total.",
            value: jds.length > 0 ? jds.length : "-",
            trend: null as null | "up" | "down",
            icon: Briefcase,
          },
        ].map(({ label, tooltip, value, trend, icon: Icon }) => (
          <div key={label} className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 hover:shadow-xl hover:shadow-on-surface/10 transition-shadow flex flex-col justify-between gap-sm min-h-24 sm:min-h-32 relative overflow-hidden">
            <div className="flex justify-between items-start gap-xs">
              <span className="text-label-md text-on-surface-variant flex items-center gap-xs leading-tight">
                {label}
                <InfoTooltip text={tooltip} />
              </span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-full bg-primary/10 flex max-[359px]:hidden items-center justify-center">
                <Icon size={16} weight="fill" className="text-primary" />
              </div>
            </div>
            <div className="flex items-baseline gap-sm">
              <span className="text-headline-xl text-on-surface font-bold">{value}</span>
              {trend === "up" && <TrendUp size={16} className="text-success-accent" />}
              {trend === "down" && <TrendDown size={16} className="text-error" />}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-gutter">
        {/* ATS Score Trend */}
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5">
          <h2 className="text-headline-md text-on-surface font-semibold mb-sm sm:mb-lg flex items-center gap-xs sm:gap-sm">
            ATS Score Trend
            <InfoTooltip text="Your best ATS score per month, from job descriptions you've tailored a resume against - the last 6 months with data." />
          </h2>
          {atsTrend.length > 0 ? (
            <div className="flex items-end gap-xs sm:gap-md h-40">
              {atsTrend.map(({ label, score }) => (
                <div key={label} className="flex-1 flex flex-col items-center gap-sm">
                  <span className="text-caption text-primary font-semibold">{score}</span>
                  <div className="w-full rounded-t-lg bg-primary/10 relative overflow-hidden" style={{ height: "100px" }}>
                    <div
                      className="absolute bottom-0 w-full bg-primary rounded-t-lg transition-all duration-700"
                      style={{ height: `${(score / maxScore) * 100}%` }}
                    />
                  </div>
                  <span className="text-caption text-on-surface-variant">{label}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-40 text-center">
              <div>
                <p className="text-body-md text-on-surface font-medium mb-xs">No score data yet</p>
                <p className="text-body-sm text-on-surface-variant">Tailor a resume to see trends</p>
              </div>
            </div>
          )}
        </div>

        {/* Weekly Applications */}
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5">
          <h2 className="text-headline-md text-on-surface font-semibold mb-sm sm:mb-lg flex items-center gap-xs sm:gap-sm">
            Applications per Week
            <InfoTooltip text="How many job descriptions you analyzed each week, over the last 6 weeks." />
          </h2>
          {jds.length > 0 ? (
            <div className="flex items-end gap-xs sm:gap-md h-40">
              {weeklyApps.map(({ week, count }) => (
                <div key={week} className="flex-1 min-w-0 flex flex-col items-center gap-sm">
                  <span className="text-caption text-on-surface-variant font-semibold">{count}</span>
                  <div className="w-full rounded-t-lg bg-secondary-container relative overflow-hidden" style={{ height: "100px" }}>
                    <div
                      className="absolute bottom-0 w-full bg-secondary rounded-t-lg transition-all duration-700"
                      style={{ height: `${(count / maxApps) * 100}%` }}
                    />
                  </div>
                  <span className="text-caption text-on-surface-variant text-center leading-tight">
                    <span className="sm:hidden">{week === "This wk" ? "Now" : week.replace(" ago", "")}</span>
                    <span className="hidden sm:inline">{week}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-40 text-center">
              <div>
                <p className="text-body-md text-on-surface font-medium mb-xs">No applications tracked yet</p>
                <p className="text-body-sm text-on-surface-variant">Analyze your first JD to start tracking</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Application Funnel */}
      <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5">
        <h2 className="text-headline-md text-on-surface font-semibold mb-sm sm:mb-lg flex items-center gap-xs sm:gap-sm">
          Application Funnel
          <InfoTooltip text="How your applications progress: Applied is every JD analyzed, Strong match is those our match score rates 70% or higher (an estimate, not an employer's screening result), and Interview/Final Round/Offer reflect the status you've set on each JD." />
        </h2>
        {jds.length > 0 || sessionId ? (
          <div className="flex flex-col gap-sm">
            {funnel.map(({ stage, count, color }) => {
              const pct = Math.round((count / funnelMax) * 100);
              return (
                <div key={stage} className="flex items-center gap-sm sm:gap-md">
                  <span className="text-label-md text-on-surface w-24 sm:w-28 shrink-0">{stage}</span>
                  <div className="flex-1 h-6 sm:h-8 bg-surface-container rounded-lg overflow-hidden">
                    <div
                      className={`h-full ${color} rounded-lg flex items-center px-sm transition-all duration-700`}
                      style={{ width: `${Math.max(pct, count > 0 ? 3 : 0)}%` }}
                    >
                      {count > 0 && <span className="text-caption text-on-primary font-bold">{count}</span>}
                    </div>
                  </div>
                  <span className="text-label-sm text-on-surface-variant w-10 text-right shrink-0">{pct}%</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center justify-center py-xl text-center">
            <div>
              <p className="text-body-md text-on-surface font-medium mb-xs">No funnel data yet</p>
              <p className="text-body-sm text-on-surface-variant">Start tracking applications by analyzing JDs</p>
            </div>
          </div>
        )}
      </div>

      {/* JD Match Scores — one row per job description, since ATS score is a
          property of "this resume against that job", not of a resume file. */}
      {jds.length > 0 && (
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5">
          <h2 className="text-headline-md text-on-surface font-semibold mb-sm sm:mb-lg flex items-center gap-xs sm:gap-sm">
            JD Match Scores
            <InfoTooltip text="Every job description you've analyzed, with its ATS score - the match between your tailored resume and that specific job." />
          </h2>
          <div className="flex flex-col gap-sm">
            {jds.map((jd) => (
              <div
                key={jd.id}
                onClick={() => router.push(`/jd/${jd.id}`)}
                className="flex items-center gap-sm sm:gap-md p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:bg-surface-container hover:shadow-sm active:bg-surface-container transition-all cursor-pointer"
              >
                <div className="w-8 h-8 sm:w-10 sm:h-10 bg-surface-container rounded-lg flex items-center justify-center text-primary shrink-0">
                  <FileDashed size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-label-md text-on-surface truncate">{jd.title}</p>
                  <p className="text-caption text-on-surface-variant">
                    {formatDate(jd.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-md shrink-0">
                  <div className="text-right">
                    <p className="text-label-md text-primary font-bold">
                      {jd.ats_score != null ? `${jd.ats_score}%` : "-"}
                    </p>
                    <p className="hidden sm:block text-caption text-on-surface-variant">ATS Score</p>
                  </div>
                  <ArrowRight size={18} className="text-on-surface-variant" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
