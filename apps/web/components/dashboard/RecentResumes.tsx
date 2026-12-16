"use client";
import Link from "next/link";
import { FileText, Plus } from "@phosphor-icons/react";
import type { JobDescription, Resume } from "@career-copilot/types";
import { EmptyState } from "@/components/ui/Page";
import { BTN_PRIMARY, BTN_QUIET, BTN_SM, ROW } from "@/components/ui/controls";
import { formatDate } from "@/lib/format-date";
import { SectionTitle } from "./SectionTitle";

const TEXT_LINE = "h-0.5 rounded-full bg-surface-container-highest";

/** A résumé drawn at thumbnail size: what the row opens. */
function PageThumb() {
  return (
    <span
      aria-hidden
      className="flex h-11 w-[34px] shrink-0 flex-col gap-[3px] rounded-[4px] border border-outline-variant bg-surface-container-lowest px-[5px] pt-[6px] transition-colors group-hover:border-primary"
    >
      <span className="h-[3px] w-3/5 rounded-full bg-on-surface-variant transition-colors group-hover:bg-primary" />
      <span className={`mt-px ${TEXT_LINE}`} />
      <span className={TEXT_LINE} />
      <span className={`w-2/3 ${TEXT_LINE}`} />
      <span className={`mt-0.5 ${TEXT_LINE}`} />
      <span className={`w-4/5 ${TEXT_LINE}`} />
    </span>
  );
}

export function RecentResumes({
  resumes,
  jds,
  ready,
  onCreate,
}: {
  resumes: Resume[];
  jds: JobDescription[];
  ready: boolean;
  onCreate: () => void;
}) {
  return (
    <section aria-labelledby="recent-resumes-title" className="flex min-w-0 flex-col">
      <SectionTitle
        id="recent-resumes-title"
        info="Your most recently updated resumes - click one to open it in Resume Builder. The percentage is its ATS score, if it's been tailored to a JD."
        aside={
          <>
            <button type="button" onClick={onCreate} className={`${BTN_QUIET} ${BTN_SM}`}>
              <Plus size={14} weight="bold" /> <span className="max-2xs:sr-only">New</span>
            </button>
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
              <div key={i} className="flex h-[72px] items-center gap-3 px-3 sm:gap-md sm:px-lg">
                <div className="skeleton h-11 w-[34px] shrink-0 rounded-[4px]" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="skeleton h-3.5 w-3/5 rounded-full" />
                  <div className="skeleton h-3 w-1/4 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : resumes.length === 0 ? (
          <EmptyState
            icon={<FileText size={20} />}
            title="No resumes yet"
            action={
              <button type="button" onClick={onCreate} className={`${BTN_PRIMARY} ${BTN_SM}`}>
                Create resume
              </button>
            }
          >
            Create your first tailored resume
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {resumes.slice(0, 5).map((r) => {
              // Which job a résumé was tailored for, where one is saved to it.
              const job = jds.find((jd) => jd.tailored_resume_id === r.id);
              const about = r.is_master ? "Master résumé" : job ? `Tailored to ${job.title}` : null;
              return (
                <li key={r.id}>
                  <Link
                    href={`/studio/${r.id}`}
                    className={`group flex min-h-[72px] items-center gap-3 px-3 py-sm sm:gap-md sm:px-lg ${ROW}`}
                  >
                    <PageThumb />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label-md text-on-surface">{r.title}</span>
                      <span className="mt-0.5 block truncate text-caption font-normal text-on-surface-variant">
                        {about && `${about} · `}
                        {formatDate(r.updated_at)}
                      </span>
                    </span>
                    {r.ats_score != null && (
                      <span className="shrink-0 text-right">
                        <span className="block text-body-lg font-semibold leading-tight tabular text-on-surface">
                          {r.ats_score}%
                        </span>
                        <span className="block text-caption font-normal text-on-surface-variant">ATS score</span>
                      </span>
                    )}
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
