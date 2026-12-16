"use client";
import { useState } from "react";
import Link from "next/link";
import type { JobDescription } from "@career-copilot/types";
import { SectionTitle } from "@/components/dashboard/SectionTitle";
import { BTN_QUIET, BTN_SM, PANEL, ROW } from "@/components/ui/controls";
import { formatDate } from "@/lib/format-date";
import { STATUS_DOT, STATUS_LABEL } from "@/lib/jd-status";

const FIRST = 6;

/** Every job, the best match first: a score belongs to "this resume against
 *  that job", not to a resume file. */
export function ScoreList({ jds }: { jds: JobDescription[] }) {
  const [all, setAll] = useState(false);
  const ranked = [...jds].sort((a, b) => (b.ats_score ?? -1) - (a.ats_score ?? -1));
  const shown = all ? ranked : ranked.slice(0, FIRST);
  return (
    <section aria-labelledby="ranked" className="flex min-w-0 flex-col">
      <SectionTitle
        id="ranked"
        info="Every job description you've analyzed, with its ATS score - the match between your tailored resume and that specific job."
        aside={
          ranked.length > FIRST && (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`${BTN_QUIET} ${BTN_SM}`}>
              {all ? "Show fewer" : `Show all ${ranked.length}`}
            </button>
          )
        }
      >
        ATS score by job
      </SectionTitle>
      <ul className={`${PANEL} divide-y divide-line overflow-hidden`}>
        {shown.map((jd) => (
          <li key={jd.id}>
            <Link
              href={`/jd/${jd.id}`}
              className={`grid min-h-[68px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-md px-md py-3 sm:px-lg md:grid-cols-[minmax(0,1fr)_7rem_minmax(0,0.7fr)_3.5rem] md:gap-x-lg ${ROW}`}
            >
              <span className="min-w-0">
                <span className="block truncate text-label-md font-semibold text-on-surface">{jd.title}</span>
                <span className="block truncate text-label-sm font-normal text-on-surface-variant">
                  {jd.company_name && `${jd.company_name} · `}
                  {formatDate(jd.created_at)}
                </span>
              </span>
              <span className="hidden items-center gap-sm whitespace-nowrap text-label-sm font-normal text-on-surface-variant md:flex">
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[jd.status]}`} />
                {STATUS_LABEL[jd.status]}
              </span>
              {jd.ats_score != null ? (
                <>
                  <span aria-hidden className="hidden h-2.5 overflow-hidden rounded-full bg-[#e6f5ec] md:block">
                    <span className="block h-full rounded-full bg-[#1b8a4c]" style={{ width: `${jd.ats_score}%` }} />
                  </span>
                  <span title={`ATS score ${jd.ats_score}%`} className="text-right font-display text-[20px] font-semibold tracking-[-0.02em] tabular text-on-surface">
                    {jd.ats_score}%
                  </span>
                </>
              ) : (
                <span className="whitespace-nowrap text-right text-label-sm font-normal text-on-surface-variant md:col-span-2">Not scored</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
