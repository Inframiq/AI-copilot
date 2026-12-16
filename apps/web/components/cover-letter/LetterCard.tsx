import Link from "next/link";
import { WarningCircle } from "@phosphor-icons/react";
import { DeleteLetter } from "./DeleteLetter";
import { formatDate } from "@/lib/format-date";
import type { CoverLetter } from "@career-copilot/types";

/**
 * A saved letter in its envelope. The page showing above the pocket is the
 * letter itself, so one can be told from another by how it begins; the
 * pocket says which job it is for. The whole card opens the letter.
 */
export function LetterCard({
  letter,
  about,
  unsaved = false,
  onDelete,
}: {
  letter: CoverLetter;
  about?: string | null;
  /** Written, and not saved yet. */
  unsaved?: boolean;
  onDelete: () => Promise<void>;
}) {
  const failed = letter.status === "failed";
  const title =
    letter.status === "pending" ? "Writing…" : failed ? "Letter not written" : letter.title || "Cover Letter";
  const opening = letter.content?.trim().slice(0, 420);
  return (
    <li className="group relative flex min-w-0 flex-col rounded-2xl bg-[#b9caff] pt-3 transition-shadow duration-200 focus-within:shadow-lg hover:shadow-lg">
      <div
        aria-hidden
        className="cl-sheet mx-3 h-[148px] overflow-hidden rounded-t-lg bg-white px-3 pt-3 shadow-md sm:mx-4 sm:h-[164px] sm:px-4 sm:pt-4"
      >
        {opening ? (
          <p className="whitespace-pre-line text-[10px] leading-[1.55] text-on-surface-variant [overflow-wrap:anywhere] sm:text-[11px]">
            {opening.replace(/\n{2,}/g, "\n\n")}
          </p>
        ) : failed ? (
          <WarningCircle size={22} className="text-error" />
        ) : (
          <span className="flex flex-col gap-2">
            {["38%", "94%", "88%", "96%", "60%"].map((w) => (
              <span key={w} className="h-1.5 rounded-full bg-surface-container-high" style={{ width: w }} />
            ))}
          </span>
        )}
      </div>
      <div className="relative -mt-11 flex flex-1 flex-col px-3 pb-2 pt-11 sm:px-4 sm:pb-3">
        {/* The pocket is drawn on its own, so its notch clips nothing else. */}
        <div aria-hidden className="absolute inset-0 drop-shadow-[0_-3px_6px_rgb(11_31_92/0.14)]">
          <div className="cl-pocket h-full rounded-b-2xl bg-[#dfe7ff]" />
        </div>
        <Link
          href={`/cover-letters/${letter.id}`}
          className={`text-label-md font-semibold outline-none after:absolute after:inset-x-0 after:bottom-0 after:-top-[116px] after:rounded-2xl after:outline-2 after:outline-offset-2 after:outline-transparent focus-visible:after:outline-primary sm:after:-top-[132px] ${
            failed ? "text-error" : "text-on-primary-fixed"
          }`}
        >
          <span className="relative line-clamp-2">{title}</span>
        </Link>
        {about && (
          <p className="relative mt-0.5 line-clamp-1 text-caption font-normal text-on-primary-fixed/80">{about}</p>
        )}
        <div className="mt-auto flex min-h-10 flex-wrap items-center justify-between gap-x-xs pt-xs">
          {unsaved && letter.status === "completed" ? (
            <span className="relative rounded-md bg-on-primary-fixed px-1.5 py-0.5 text-caption font-medium text-white">
              Not saved
            </span>
          ) : (
            <span className="relative text-caption font-normal text-on-primary-fixed/80">
              {formatDate(letter.created_at)}
            </span>
          )}
          <div className="relative z-10 -mr-1.5">
            <DeleteLetter compact onDelete={onDelete} />
          </div>
        </div>
      </div>
    </li>
  );
}
