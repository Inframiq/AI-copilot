"use client";
import { useEffect, useState } from "react";
import { Check, WarningCircle } from "@phosphor-icons/react";
import { BTN_MD } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { PdfPage } from "./PdfPage";

/**
 * What an upload goes through, each with the second it starts at.
 *
 * Reading the file is one request that reports no progress, so the first
 * three are paced, not read from it. The last is real: it shows only once the
 * résumé is back, so a slow read never looks finished.
 */
export const UPLOAD_STEPS = [
  { label: "Uploading your resume", at: 0 },
  { label: "Extracting resume information", at: 3 },
  { label: "Structuring your content", at: 11 },
  { label: "Preparing your resume editor", at: Infinity },
] as const;

/** Past this, it says the read is slower than usual. */
const SLOW_AFTER = 60;

export interface UploadFailure {
  title: string;
  message: string;
}

/** The whole page while an upload is read, and when it fails: the file, what
 *  is happening to it, and the way on. */
export function UploadProgress({
  fileName,
  opening,
  failure,
  onRetry,
  other,
}: {
  fileName: string;
  /** The résumé is back; the editor is on its way. */
  opening: boolean;
  failure: UploadFailure | null;
  onRetry: () => void;
  /** The way out after a failure: another file, or the résumé as it is. */
  other: { label: string; onClick: () => void };
}) {
  return (
    <section
      aria-label="Reading the upload"
      aria-busy={!failure}
      className="rb-latest flex min-h-[460px] flex-col overflow-hidden rounded-2xl p-md text-white sm:p-xl"
    >
      <p title={fileName} className="truncate text-label-md font-medium text-white/75">
        {fileName}
      </p>
      <div className="my-auto flex flex-col items-center gap-lg py-lg sm:flex-row sm:gap-xl lg:gap-[72px] lg:px-xxl">
        <PdfPage scanning={!failure} run={150} className="w-[138px] rounded-lg! shadow-2xl sm:w-[200px] lg:w-[250px]" />
        {failure ? (
          <div role="alert" className="flex min-w-0 max-w-[26rem] flex-col gap-sm max-sm:items-center max-sm:text-center">
            <WarningCircle size={32} weight="fill" className="text-[#ffb4a8]" />
            <h2 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]">
              {failure.title}
            </h2>
            <p className="text-body-md text-white/85 [overflow-wrap:anywhere]">{failure.message}</p>
            <div className="mt-md flex flex-wrap gap-sm max-sm:justify-center">
              <button type="button" onClick={onRetry} className={`${WHITE} ${BTN_MD}`}>
                Try again
              </button>
              <button type="button" onClick={other.onClick} className={`${OUTLINE} ${BTN_MD}`}>
                {other.label}
              </button>
            </div>
          </div>
        ) : (
          <Steps opening={opening} />
        )}
      </div>
    </section>
  );
}

const WHITE = `inline-flex items-center rounded-lg bg-white font-semibold text-on-primary-fixed transition-colors hover:bg-primary-fixed ${FOCUS_RING}`;
const OUTLINE = `inline-flex items-center rounded-lg border border-white/35 font-semibold text-white transition-colors hover:bg-white/15 ${FOCUS_RING}`;

function Steps({ opening }: { opening: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const last = UPLOAD_STEPS.length - 1;
  let current = 0;
  UPLOAD_STEPS.forEach((s, i) => { if (seconds >= s.at) current = i; });
  if (opening) current = last;

  return (
    <div className="flex min-w-0 flex-col">
      <p className="sr-only" aria-live="polite">{UPLOAD_STEPS[current].label}</p>
      <ol aria-hidden className="flex flex-col gap-md sm:gap-lg">
        {UPLOAD_STEPS.map((step, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <li
              key={step.label}
              className={`flex items-center gap-3 transition-opacity duration-500 sm:gap-md ${done ? "opacity-75" : now ? "" : "opacity-40"}`}
            >
              <span className="relative flex h-7 w-7 shrink-0 items-center justify-center">
                {done ? (
                  <span className="tp-check flex h-7 w-7 items-center justify-center rounded-full bg-white text-on-primary-fixed">
                    <Check size={15} weight="bold" />
                  </span>
                ) : (
                  <>
                    <span
                      className={`absolute inset-0 rounded-full border-2 ${now ? "tp-ring border-white/25 border-t-white" : "border-white/50"}`}
                    />
                    {now && <span className="h-2 w-2 rounded-full bg-white" />}
                  </>
                )}
              </span>
              <span
                className={`font-display text-[17px] tracking-[-0.015em] sm:whitespace-nowrap sm:text-[19px] lg:text-[22px] ${now ? "font-semibold" : "font-medium"}`}
              >
                {step.label}
                {now ? "..." : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="tabular mt-lg pl-10 text-label-md font-normal text-white/75 sm:pl-11">
        {seconds >= SLOW_AFTER && !opening ? "Taking longer than usual. Still working." : `${seconds}s`}
      </p>
    </div>
  );
}
