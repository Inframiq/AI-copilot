"use client";
import { BTN_MD } from "@/components/ui/controls";
import { ProgressStage, STAGE_OUTLINE, STAGE_WHITE, type StageFailure } from "@/components/ui/ProgressStage";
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

export type UploadFailure = StageFailure;

/** The whole page while an upload is read, and when it fails. */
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
    <ProgressStage
      label="Reading the upload"
      heading={fileName}
      className="rb-latest"
      picture={
        <PdfPage scanning={!failure} run={150} className="w-[138px] rounded-lg! shadow-2xl sm:w-[200px] lg:w-[250px]" />
      }
      steps={UPLOAD_STEPS}
      opening={opening}
      failure={
        failure && {
          ...failure,
          actions: (
            <>
              <button type="button" onClick={onRetry} className={`${STAGE_WHITE} ${BTN_MD}`}>
                Try again
              </button>
              <button type="button" onClick={other.onClick} className={`${STAGE_OUTLINE} ${BTN_MD}`}>
                {other.label}
              </button>
            </>
          ),
        }
      }
    />
  );
}
