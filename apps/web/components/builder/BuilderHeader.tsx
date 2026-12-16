"use client";
import { ArrowLeft, CheckCircle, CircleNotch, Eye, WarningCircle } from "@phosphor-icons/react";
import { useResumeStore } from "@/stores/resume-store";
import { FOCUS_RING } from "@/lib/focus";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { BTN_QUIET } from "@/components/ui/controls";
import { ResumeName } from "@/components/resume/ResumeName";
import { SaveButton } from "@/components/studio/SaveButton";

/**
 * Back, the résumé's name, whether it is saved, and Save. The status reads
 * straight off resume-store's isDirty / isSaving / saveError: edits autosave,
 * and Save writes them now.
 */
export function BuilderHeader({
  title,
  onBack,
  backLabel,
  onSave,
  onPreview,
}: {
  title: string;
  onBack: () => void;
  backLabel: string;
  onSave: () => void;
  /** Straight to the finished page from any section. Left out on the last,
   *  whose own next step it is. */
  onPreview?: () => void;
}) {
  const isDirty = useResumeStore((s) => s.isDirty);
  const isSaving = useResumeStore((s) => s.isSaving);
  const saveError = useResumeStore((s) => s.saveError);
  const conflict = useResumeStore((s) => s.conflictUpdatedAt !== null);

  // Error first: a failed write matters more than whatever else is pending,
  // and showing "Saving…" over a failure would be a lie. A conflict (saved
  // on another device; ResumeConflictModal is asking) holds every save.
  const problem = conflict ? "Not saved - changed on another device" : saveError;

  return (
    <div className="shrink-0">
      <header className="flex items-center gap-xs border-b border-line bg-surface px-sm py-sm sm:gap-md sm:px-lg">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className={`flex shrink-0 items-center gap-xs rounded-lg p-sm text-label-md text-on-surface-variant transition-colors hover:text-on-surface ${FOCUS_RING}`}
        >
          <ArrowLeft size={16} />
          {/* Collapses to the arrow where the row cannot hold the label, the
              name and the save status at once. aria-label carries the name so
              the button is never announced as unlabelled. */}
          <span className="hidden lg:inline">{backLabel}</span>
        </button>
        <span aria-hidden className="h-4 w-px shrink-0 bg-outline-variant/40" />
        <ResumeName name={title} />
        <BetaBadge className="max-[419px]:hidden" />
        <div className="ml-auto flex shrink-0 items-center gap-xs sm:gap-sm">
          {!problem && (
            <span
              data-testid="save-status"
              className={`hidden items-center gap-xs text-caption sm:flex ${isSaving || isDirty ? "text-on-surface-variant" : "text-success"}`}
            >
              {isSaving ? (
                <><CircleNotch size={14} className="animate-spin" /> Saving…</>
              ) : isDirty ? (
                "Unsaved changes"
              ) : (
                <><CheckCircle size={14} weight="fill" /> All changes saved</>
              )}
            </span>
          )}
          {onPreview && (
            <button
              type="button"
              onClick={onPreview}
              aria-label="Preview"
              className={`${BTN_QUIET} h-9 px-sm text-label-md`}
            >
              <Eye size={16} />
              <span className="hidden sm:inline">Preview</span>
            </button>
          )}
          <SaveButton label="Save Resume" savedLabel="Saved" saved={false} isSaving={isSaving} onSave={onSave} />
        </div>
      </header>
      {/* On its own line: the reason is a sentence, and on a phone it pushed
          everything else off the header. */}
      {problem && (
        <p
          role="alert"
          data-testid="save-status"
          className="flex items-center gap-xs border-b border-error/20 bg-error-container px-md py-sm text-caption text-on-error-container sm:px-lg"
        >
          <WarningCircle size={14} weight="fill" className="shrink-0" />
          {problem}
        </p>
      )}
    </div>
  );
}
