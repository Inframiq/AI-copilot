"use client";
import { useState } from "react";
import Link from "next/link";
import type { JobDescription } from "@career-copilot/types";
import { StatusSelect } from "@/components/jd/StatusSelect";
import { SectionTitle } from "@/components/dashboard/SectionTitle";
import { BTN_QUIET, BTN_SM, PANEL } from "@/components/ui/controls";
import { formatDate } from "@/lib/format-date";
import { FOCUS_RING } from "@/lib/focus";
import { useJdStatus } from "@/lib/use-jd-status";

const FIRST = 6;

/** Every job, the best match first, each with where it stands: a score belongs
 *  to "this resume against that job", not to a resume file. */
export function JobList({ jds }: { jds: JobDescription[] }) {
  const { changeStatus, statusError } = useJdStatus();
  const [all, setAll] = useState(false);
  const ranked = [...jds].sort((a, b) => (b.ats_score ?? -1) - (a.ats_score ?? -1));
  const shown = all ? ranked : ranked.slice(0, FIRST);
  return (
    <section aria-labelledby="ranked" className="flex min-w-0 flex-col">
      <SectionTitle
        id="ranked"
        info="Every job you've analyzed. Set how far each one got and the chart above follows. The ATS score is the match between your tailored resume and that job."
        aside={
          ranked.length > FIRST && (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`${BTN_QUIET} ${BTN_SM}`}>
              {all ? "Show fewer" : `Show all ${ranked.length}`}
            </button>
          )
        }
      >
        Your jobs
      </SectionTitle>
      {statusError && <p role="alert" className="pb-sm text-body-sm text-error">{statusError}</p>}
      <ul className={`${PANEL} divide-y divide-line overflow-hidden`}>
        {shown.map((jd) => (
          // The name's link covers the row; the status sits above it.
          <li
            key={jd.id}
            className="relative grid min-h-[68px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-md gap-y-sm px-md py-3 transition-colors hover:bg-surface-container-low sm:grid-cols-[minmax(0,1fr)_148px_4.5rem] sm:px-lg lg:grid-cols-[minmax(0,1fr)_148px_minmax(0,0.6fr)_4.5rem] lg:gap-x-lg"
          >
            <div className="min-w-0">
              <Link
                href={`/jd/${jd.id}`}
                className={`block truncate rounded-sm text-label-md font-semibold text-on-surface after:absolute after:inset-0 ${FOCUS_RING}`}
              >
                {jd.title}
              </Link>
              <span className="block truncate text-label-sm font-normal text-on-surface-variant">
                {jd.company_name && `${jd.company_name} · `}
                {formatDate(jd.created_at)}
              </span>
            </div>
            <StatusSelect
              jd={jd}
              onChange={(status) => void changeStatus(jd.id, status)}
              className="z-[1] max-sm:order-3 max-sm:col-span-2 max-sm:w-[168px]"
            />
            {jd.ats_score != null ? (
              <>
                <span aria-hidden className="hidden h-2.5 overflow-hidden rounded-full bg-[#e6f5ec] lg:block">
                  <span className="block h-full rounded-full bg-[#1b8a4c]" style={{ width: `${jd.ats_score}%` }} />
                </span>
                <span title={`ATS score ${jd.ats_score}%`} className="text-right font-display text-[20px] font-semibold tracking-[-0.02em] tabular text-on-surface">
                  {jd.ats_score}%
                </span>
              </>
            ) : (
              <span className="whitespace-nowrap text-right text-label-sm font-normal text-on-surface-variant lg:col-span-2">Not scored</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
