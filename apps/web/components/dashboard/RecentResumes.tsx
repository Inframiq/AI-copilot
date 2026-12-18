"use client";
import Link from "next/link";
import { CaretRight, Plus } from "@phosphor-icons/react";
import type { JobDescription, Resume } from "@career-copilot/types";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { PageThumb } from "@/components/ui/PageThumb";
import { FirstPageScene } from "@/components/ui/empty-scenes";
import { BTN_PRIMARY, BTN_QUIET, BTN_SM, ROW } from "@/components/ui/controls";
import { formatDate } from "@/lib/format-date";
import { NEW_RESUME } from "@/lib/new-resume";
import { SectionTitle } from "./SectionTitle";

export function RecentResumes({
  resumes,
  jds,
  ready,
}: {
  resumes: Resume[];
  jds: JobDescription[];
  ready: boolean;
}) {
  return (
    <section aria-labelledby="recent-resumes-title" className="flex min-w-0 flex-col">
      <SectionTitle
        id="recent-resumes-title"
        info="Your most recently updated resumes - click one to open it in Resume Builder. The percentage is its ATS score, if it's been tailored to a JD."
        aside={
          <>
            <Link href={NEW_RESUME} className={`${BTN_QUIET} ${BTN_SM} last:-mr-3`}>
              <Plus size={14} weight="bold" /> <span className="max-2xs:sr-only">New</span>
            </Link>
            {ready && resumes.length > 0 && (
              <Link href="/studio" className={`${BTN_QUIET} ${BTN_SM} -mr-3`}>
                View all
              </Link>
            )}
          </>
        }
      >
        Recent resumes
      </SectionTitle>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface-container-lowest">
        {!ready ? (
          <div aria-hidden className="divide-y divide-line">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex h-[76px] items-center gap-3 px-3 sm:gap-md sm:px-lg">
                <div className="skeleton h-[46px] w-9 shrink-0 rounded-[4px]" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="skeleton h-3.5 w-3/5 rounded-full" />
                  <div className="skeleton h-3 w-1/4 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : resumes.length === 0 ? (
          <EmptyStage
            scene={<FirstPageScene />}
            tone="stone"
            title="No resumes yet"
            action={
              <Link href={NEW_RESUME} className={`${BTN_PRIMARY} ${BTN_SM}`}>
                Create resume
              </Link>
            }
          >
            Create your first tailored resume
          </EmptyStage>
        ) : (
          <ul className="divide-y divide-line">
            {resumes.slice(0, 5).map((r, i) => {
              // Which job a résumé was tailored for, where one is saved to it.
              const job = jds.find((jd) => jd.tailored_resume_id === r.id);
              const about = r.is_master ? "Master résumé" : job ? `Tailored to ${job.title}` : null;
              return (
                // Phones: the three most recent; View all has the rest.
                <li key={r.id} className={i > 2 ? "max-sm:hidden" : undefined}>
                  <Link
                    href={`/studio/${r.id}`}
                    className={`group flex min-h-[76px] items-center gap-3 px-4 py-3 sm:gap-md sm:px-lg sm:py-sm ${ROW}`}
                  >
                    <PageThumb accent={r.is_master} />
                    <span className="min-w-0 flex-1">
                      {/* Phones: up to two lines, so a long title is read, not cut. */}
                      <span title={r.title} className="block truncate text-label-md font-semibold text-on-surface">
                        {r.title}
                      </span>
                      {/* What it is gives way before when it changed does; on the
                          narrowest phones each has its own line. */}
                      <span className="mt-0.5 flex min-w-0 text-label-sm max-2xs:flex-col font-normal text-on-surface-variant">
                        {about && (

                          <>
                            <span className="truncate">{about}</span>
                            <span aria-hidden className="shrink-0 px-1.5 text-outline max-2xs:hidden">
                              ·
                            </span>
                          </>
                        )}
                        <span className="shrink-0 tabular">{formatDate(r.updated_at)}</span>
                      </span>
                    </span>
                    {r.ats_score != null && (
                      <span className="shrink-0 text-right">
                        <span className="block text-body-lg font-semibold leading-tight tabular text-on-surface">
                          {r.ats_score}%
                        </span>
                        <span className="mt-0.5 block text-caption font-normal text-on-surface-variant">ATS score</span>
                      </span>
                    )}
                    <CaretRight
                      size={14}
                      weight="bold"
                      aria-hidden
                      className="shrink-0 text-outline transition-[color,translate] duration-150 group-hover:translate-x-0.5 group-hover:text-primary max-sm:hidden motion-reduce:translate-x-0"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
