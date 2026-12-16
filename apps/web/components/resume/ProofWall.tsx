"use client";
import Link from "next/link";
import { Plus, Trash } from "@phosphor-icons/react";
import { ScoreRing } from "@/components/jd/MatchVerdict";
import { BTN_DANGER, BTN_ICON, BTN_SM } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { formatDate } from "@/lib/format-date";
import type { Resume } from "@career-copilot/types";
import { ResumeSheet } from "./ResumeSheet";

const GRID = "grid grid-cols-2 gap-x-sm gap-y-md sm:gap-x-md sm:gap-y-lg md:grid-cols-3 xl:grid-cols-4 3xl:grid-cols-5";
const PAGE =
  "shadow-md transition-[translate,box-shadow] duration-300 ease-out group-hover:-translate-y-1.5 group-hover:shadow-xl motion-reduce:group-hover:translate-y-0";

/**
 * The saved résumés as printed pages, each between its crop marks, with a
 * blank one first to start another. A page is the résumé's own first page,
 * so it is found by looking rather than by reading a list of names.
 */
export function ProofWall({
  resumes,
  onCreate,
  onDelete,
  confirming,
  onCancelDelete,
}: {
  resumes: Resume[];
  onCreate: () => void;
  onDelete: (id: string) => void;
  /** The résumé whose bin has been pressed once. */
  confirming: string | null;
  onCancelDelete: () => void;
}) {
  return (
    <section aria-label="Your resumes" className="rounded-2xl bg-[#efebff] p-sm sm:p-lg">
      <ul className={GRID}>
        <li className="min-w-0">
          <button type="button" onClick={onCreate} className={`group block w-full rounded-lg text-left ${FOCUS_RING}`}>
            <span className="rb-crop block">
              <span
                className={`relative grid aspect-[210/297] w-full place-items-center rounded-[3px] bg-white ${PAGE}`}
              >
                <BlankPage />
                <span className="relative grid h-14 w-14 place-items-center rounded-full bg-[#6a4df5] text-white shadow-lg transition-transform duration-300 group-hover:rotate-90 motion-reduce:transition-none sm:h-16 sm:w-16">
                  <Plus size={26} weight="bold" />
                </span>
              </span>
            </span>
            <span className="block px-1.5 sm:px-3.5 pt-xs text-label-md font-semibold text-on-primary-fixed">
              Create a new resume
            </span>
            <span className="block px-1.5 sm:px-3.5 text-caption font-normal text-on-primary-fixed/75">
              Blank or from a PDF
            </span>
          </button>
        </li>
        {resumes.map((r) => (
          <li key={r.id} className="group relative flex min-w-0 flex-col">
            <div className="rb-crop relative">
              <div className={`relative ${PAGE}`}>
                <ResumeSheet resume={r} />
                {r.is_master && (
                  <span
                    aria-hidden
                    className="absolute right-[3%] top-0 h-7 w-3.5 bg-[#6a4df5] [clip-path:polygon(0_0,100%_0,100%_100%,50%_72%,0_100%)] sm:h-9 sm:w-5"
                  />
                )}
                {r.ats_score != null && (
                  <span className="absolute -bottom-3 right-2 rounded-full bg-white p-0.5 shadow-md">
                    <ScoreRing score={r.ats_score} />
                  </span>
                )}
              </div>
            </div>
            <div className="min-w-0 flex-1 px-1.5 pt-xs sm:px-3.5">
              <Link
                href={`/studio/${r.id}`}
                title={r.title}
                className="text-label-md font-semibold text-on-primary-fixed outline-none after:absolute after:inset-0 after:rounded-lg after:outline-2 after:outline-offset-2 after:outline-transparent focus-visible:after:outline-primary"
              >
                <span className="line-clamp-3 [overflow-wrap:anywhere] sm:line-clamp-2">{r.title}</span>
              </Link>
              <div className={`flex items-center justify-between ${confirming === r.id ? "flex-wrap" : ""}`}>
                <p className="text-caption font-normal text-on-primary-fixed/75">Edited {formatDate(r.updated_at)}</p>
                {/* One button throughout: pressing it must not take its focus. */}
                {!r.is_master && (
                  <DeleteButton
                    confirming={confirming === r.id}
                    onClick={() => onDelete(r.id)}
                    onBlur={onCancelDelete}
                  />
                )}
              </div>
              {/* The profile's master résumé is deleted from Profile only. */}
              {r.is_master && (
                <p className="text-caption font-normal text-on-primary-fixed/75">
                  Master résumé · delete it from Profile
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Two presses: the bin, then the same button saying so. */
function DeleteButton({
  confirming,
  onClick,
  onBlur,
}: {
  confirming?: boolean;
  onClick: () => void;
  onBlur: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onBlur={onBlur}
      aria-label="Delete resume"
      title={confirming ? undefined : "Delete resume"}
      className={`relative z-10 ${confirming ? `${BTN_DANGER} ${BTN_SM} mt-xs px-sm!` : `${BTN_ICON} -mr-2 hover:bg-white/70! hover:text-error`}`}
    >
      {confirming ? "Click again to delete" : <Trash size={16} />}
    </button>
  );
}

/** The parts of a résumé, marked out and waiting. */
function BlankPage() {
  return (
    <svg aria-hidden viewBox="0 0 210 297" fill="none" className="absolute inset-0 h-full w-full">
      <g stroke="#cfc5fb" strokeWidth="2" strokeDasharray="5 6" strokeLinecap="round">
        <rect x="18" y="20" width="174" height="36" rx="5" />
        <rect x="18" y="70" width="174" height="44" rx="5" />
        <rect x="18" y="128" width="174" height="92" rx="5" />
        <rect x="18" y="234" width="174" height="43" rx="5" />
      </g>
    </svg>
  );
}

/** The wall before the résumés arrive, in its own shape. */
export function ProofWallLoading() {
  return (
    <div aria-hidden className="rounded-2xl bg-[#efebff] p-sm sm:p-lg">
      <div className={GRID}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <div className="rb-crop">
              <div className="skeleton aspect-[210/297] w-full rounded-[3px]" />
            </div>
            <div className="skeleton mx-3.5 mt-xs h-4 rounded-full" />
            <div className="skeleton mx-3.5 mt-1.5 h-3 w-1/2 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
