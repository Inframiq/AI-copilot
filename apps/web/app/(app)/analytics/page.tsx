"use client";
import { useQuery } from "@tanstack/react-query";
import { settled, usePageReady } from "@/lib/reveal";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { apiClient } from "@/lib/api-client";
import { Page, PageHeader } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { CalendarScene, TrendScene } from "@/components/ui/empty-scenes";
import { PANEL } from "@/components/ui/controls";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { ScoreChart } from "@/components/analytics/ScoreChart";
import { JobList } from "@/components/analytics/JobList";
import { Stream } from "@/components/analytics/Stream";
import { WeekChart, lastWeeks } from "@/components/analytics/WeekChart";
import type { JDStatus, JobDescription } from "@career-copilot/types";

const INTERVIEW: JDStatus[] = ["interview", "final_round", "offer", "accepted"];
const FINAL_ROUND: JDStatus[] = ["final_round", "offer", "accepted"];
const OFFER: JDStatus[] = ["offer", "accepted"];

export default function AnalyticsPage() {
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

  if (!ready) {
    return (
      <Page>
        <PageHeader title="Analytics" />
        <div aria-hidden className="skeleton h-[360px] rounded-2xl sm:h-[440px]" />
        <div className="grid grid-cols-1 gap-section md:grid-cols-2 md:gap-3">
          <SkeletonCard lines={6} className="min-w-0" />
          <SkeletonCard lines={6} className="min-w-0" />
        </div>
      </Page>
    );
  }

  const reached = (statuses: JDStatus[]) => jds.filter((jd) => statuses.includes(jd.status)).length;
  const stages = [
    { label: "Analyzed", count: jds.length },
    // Our own keyword-match score, not a real screening result: nobody knows
    // whether an employer's system passed you, so the label mustn't say so.
    { label: "Strong match", count: jds.filter((jd) => (jd.ats_score ?? 0) >= 70).length },
    { label: "Interview", count: reached(INTERVIEW) },
    { label: "Final round", count: reached(FINAL_ROUND) },
    { label: "Offer", count: reached(OFFER) },
  ];

  // ATS scores live on the JD (each JD's latest completed tailoring session),
  // not on Resume - a resume has no single score, since it can be tailored
  // against many JDs with different results. See JobDescription.ats_score.
  const scores = jds.flatMap((jd) => (jd.ats_score != null ? [jd.ats_score] : []));
  const weeks = lastWeeks(jds);

  return (
    <Page>
      <PageHeader title="Analytics" />

      <Stream stages={stages} />

      {/* Right under the picture, so a status set here is seen to move it. */}
      {jds.length > 0 && <JobList jds={jds} />}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <section aria-label="ATS scores" className={`${PANEL} flex min-w-0 flex-col gap-lg p-md sm:p-lg`}>
          <Figures
            figures={[
              {
                label: "Best ATS Score",
                tooltip: "The highest ATS score across every job you've tailored a resume to.",
                value: scores.length ? `${Math.max(...scores)}%` : "-",
              },
              {
                label: "Avg ATS Score",
                tooltip: "The average ATS score across all your scored jobs. Each dot below is one of the latest 24, oldest first; the dashed line is a strong match, 70%.",
                value: scores.length ? `${Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)}%` : "-",
              },
            ]}
          />
          {scores.length > 0 ? (
            <ScoreChart jds={jds} />
          ) : (
            <EmptyStage small scene={<TrendScene />} tone="mint" title="No score data yet">
              Tailor a resume to see trends
            </EmptyStage>
          )}
        </section>

        <section aria-label="Activity" className={`${PANEL} flex min-w-0 flex-col gap-lg p-md sm:p-lg`}>
          <Figures
            figures={[
              {
                label: "Resumes Made",
                tooltip:
                  "Every resume you've built in Resume Builder or tailored to a job, including ones you've since deleted. Uploads aren't counted, and resumes deleted before 8 Dec 2026 aren't on record.",
                value: made?.total ? String(made.total) : "-",
              },
              {
                label: "Jobs in 6 Weeks",
                tooltip: "How many job descriptions you analyzed each week, over the last 6 weeks. Each block is one job.",
                value: jds.length ? String(weeks.reduce((sum, w) => sum + w.jobs.length, 0)) : "-",
              },
            ]}
          />
          {jds.length > 0 ? (
            <WeekChart weeks={weeks} />
          ) : (
            <EmptyStage small scene={<CalendarScene />} tone="mint" title="No applications tracked yet">
              Analyze your first JD to start tracking
            </EmptyStage>
          )}
        </section>
      </div>
    </Page>
  );
}

/** The two numbers a chart adds up to, above it. */
function Figures({ figures }: { figures: { label: string; tooltip: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-md">
      {figures.map(({ label, tooltip, value }) => (
        <div key={label} className="flex min-w-0 flex-col-reverse justify-end gap-1.5">
          <dt className="flex items-center gap-xs text-label-md font-normal text-on-surface-variant">
            {label}
            <InfoTooltip text={tooltip} />
          </dt>
          <dd className="font-display text-[36px] font-semibold leading-none tracking-[-0.03em] tabular text-on-surface sm:text-[40px]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
