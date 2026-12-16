"use client";
import Link from "next/link";
import { ArrowRight, Trash } from "@phosphor-icons/react";
import { ActionTile } from "@/components/dashboard/ActionTile";
import { SectionTitle } from "@/components/dashboard/SectionTitle";
import { CreateScene, UploadScene } from "@/components/dashboard/scenes";
import { BTN_DANGER, BTN_ICON, BTN_MD, BTN_SM, CARD_LINK } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { formatDate } from "@/lib/format-date";
import type { Resume } from "@career-copilot/types";
import { ResumeSheet } from "./ResumeSheet";

interface Deleting {
  onDelete: (id: string) => void;
  /** The résumé whose bin has been pressed once. */
  confirming: string | null;
  onCancelDelete: () => void;
}

const TOP = "grid gap-sm sm:gap-3 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]";
const WAYS = "grid grid-cols-2 gap-sm sm:gap-3 lg:grid-cols-1";
const REST = "grid grid-cols-2 gap-sm sm:gap-3 md:grid-cols-3 3xl:grid-cols-4";

/**
 * The saved résumés, newest first: the last one worked on is the large card,
 * ready to go on with, beside the two ways to start another. The rest follow.
 */
export function ResumeShelf({
  resumes: [latest, ...others],
  onCreate,
  onUpload,
  ...deleting
}: { resumes: Resume[]; onCreate: () => void; onUpload: () => void } & Deleting) {
  return (
    <>
      <div className={TOP}>
        <LatestResume resume={latest} {...deleting} />
        <div className={WAYS}>
          <ActionTile
            title="Create a new resume"
            note="Start blank"
            tone="violet"
            scene={<CreateScene />}
            onClick={onCreate}
            className="lg:h-full"
          />
          <ActionTile
            title="Upload a resume"
            note="From a PDF"
            tone="sky"
            scene={<UploadScene />}
            onClick={onUpload}
            className="lg:h-full"
          />
        </div>
      </div>

      {others.length > 0 && (
        <section aria-labelledby="other-resumes" className="flex min-w-0 flex-col">
          <SectionTitle id="other-resumes">
            Other resumes
            <span className="tabular ml-1 text-label-md font-normal text-on-surface-variant">{others.length}</span>
          </SectionTitle>
          <ul className={REST}>
            {others.map((r) => (
              <ResumeCard key={r.id} resume={r} {...deleting} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function LatestResume({ resume: r, onDelete, confirming, onCancelDelete }: { resume: Resume } & Deleting) {
  return (
    <section
      aria-label="Last edited"
      className={`rb-latest group relative isolate flex min-h-[300px] flex-col overflow-hidden rounded-2xl p-md text-white sm:min-h-[332px] sm:p-xl ${CARD_LINK}`}
    >
      {/* The page itself, coming up from the card's corner. */}
      <div
        aria-hidden
        className="absolute -right-10 top-[104px] -z-10 w-[190px] max-2xs:-right-16 max-2xs:top-[150px] max-2xs:w-[170px] rotate-[5deg] transition-transform duration-500 ease-out group-hover:-translate-y-2 motion-reduce:transition-none sm:right-[5%] sm:top-12 sm:w-[270px] xl:w-[310px]"
      >
        <ResumeSheet resume={r} className="rounded-lg! shadow-2xl" />
      </div>

      <div className="sm:max-w-[48%]">
        <p className="text-label-md font-medium text-white/75">Last edited {formatDate(r.updated_at)}</p>
        <h2
          title={r.title}
          className="mt-sm line-clamp-3 font-display text-[23px] font-semibold leading-[1.15] tracking-[-0.025em] [overflow-wrap:anywhere] sm:line-clamp-4 sm:text-[32px]"
        >
          {r.title}
        </h2>
      </div>
      <div className="max-w-[54%] sm:max-w-[48%]">
        {r.ats_score != null && (
          <p className="mt-sm text-body-md text-white/85">
            <span className="tabular font-semibold text-white">{r.ats_score}%</span> ATS score
          </p>
        )}
        {/* The profile's master résumé is deleted from Profile only. */}
        {r.is_master && <p className="mt-xs text-label-sm text-white/75">Master résumé · delete it from Profile</p>}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-sm pt-lg sm:max-w-[48%]">
        <Link
          href={`/studio/${r.id}`}
          className={`inline-flex h-11 items-center gap-sm whitespace-nowrap rounded-xl bg-white px-md text-label-md font-semibold text-on-primary-fixed transition-colors after:absolute after:inset-0 hover:bg-primary-fixed ${FOCUS_RING}`}
        >
          Continue editing <ArrowRight size={16} weight="bold" />
        </Link>
        {!r.is_master && (
          <DeleteButton
            confirming={confirming === r.id}
            onClick={() => onDelete(r.id)}
            onBlur={onCancelDelete}
            onDark
          />
        )}
      </div>
    </section>
  );
}

function ResumeCard({ resume: r, onDelete, confirming, onCancelDelete }: { resume: Resume } & Deleting) {
  return (
    <li
      className={`group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface-container-lowest ${CARD_LINK}`}
    >
      <div aria-hidden className="relative h-32 overflow-hidden border-b border-line bg-[#f3f5fb] sm:h-44">
        <div className="absolute inset-x-[11%] top-4 transition-transform duration-300 ease-out group-hover:-translate-y-1.5 motion-reduce:transition-none sm:top-6">
          <ResumeSheet resume={r} className="rounded-md! shadow-md" />
        </div>
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-md">
        <Link
          href={`/studio/${r.id}`}
          title={r.title}
          className="text-label-md font-semibold text-on-surface outline-none after:absolute after:inset-0 after:rounded-2xl after:outline-2 after:-outline-offset-2 after:outline-transparent focus-visible:after:outline-primary"
        >
          <span className="line-clamp-3 [overflow-wrap:anywhere] sm:line-clamp-2">{r.title}</span>
        </Link>
        {r.is_master && (
          <p className="mt-xs text-caption font-normal text-on-surface-variant">
            Master résumé · delete it from Profile
          </p>
        )}
        <div
          className={`mt-auto flex items-center justify-between gap-xs pt-xs ${confirming === r.id ? "flex-wrap" : ""}`}
        >
          <p className="flex min-w-0 flex-wrap gap-x-sm text-caption font-normal text-on-surface-variant">
            {r.ats_score != null && (
              <span>
                <span className="tabular font-semibold text-on-surface">{r.ats_score}%</span> ATS
              </span>
            )}
            <span>{formatDate(r.updated_at)}</span>
          </p>
          {/* One button throughout: pressing it must not take its focus. */}
          {!r.is_master && (
            <DeleteButton confirming={confirming === r.id} onClick={() => onDelete(r.id)} onBlur={onCancelDelete} />
          )}
        </div>
      </div>
    </li>
  );
}

/** Two presses: the bin, then the same button saying so. */
function DeleteButton({
  confirming,
  onClick,
  onBlur,
  onDark = false,
}: {
  confirming: boolean;
  onClick: () => void;
  onBlur: () => void;
  onDark?: boolean;
}) {
  const bin = onDark
    ? `${BTN_ICON} h-11! w-11! text-white/80! hover:bg-white/15! hover:text-white!`
    : `${BTN_ICON} -mr-2 hover:text-error`;
  const sure = `${BTN_DANGER} ${onDark ? `${BTN_MD} h-11!` : `${BTN_SM} px-sm!`}`;
  return (
    <button
      type="button"
      onClick={onClick}
      onBlur={onBlur}
      aria-label="Delete resume"
      title={confirming ? undefined : "Delete resume"}
      className={`relative z-10 ${confirming ? sure : bin}`}
    >
      {confirming ? "Click again to delete" : <Trash size={onDark ? 18 : 16} />}
    </button>
  );
}

/** The shelf before the résumés arrive, in its own shape. */
export function ResumeShelfLoading() {
  return (
    <div aria-hidden className="flex flex-col gap-section">
      <div className={TOP}>
        <div className="skeleton h-[300px] rounded-2xl sm:h-[332px]" />
        <div className={WAYS}>
          <div className="skeleton h-[148px] rounded-2xl lg:h-auto" />
          <div className="skeleton h-[148px] rounded-2xl lg:h-auto" />
        </div>
      </div>
      <div className={REST}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-64 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
