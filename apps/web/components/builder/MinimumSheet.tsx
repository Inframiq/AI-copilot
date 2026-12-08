"use client";
import { ArrowRight, WarningCircle } from "@phosphor-icons/react";
import { Sheet, SheetBody } from "@/components/ui/Sheet";
import { FOCUS_RING } from "@/lib/focus";
import type { MinimumGap } from "@/lib/resume-minimum";
import type { SectionId } from "@/lib/section-completeness";

/**
 * What a résumé still needs before the Builder hands it on (lib/resume-
 * minimum): each item jumps to its section. Extras stay optional and are
 * never listed.
 */
export function MinimumSheet({
  gaps,
  onGo,
  onClose,
}: {
  gaps: MinimumGap[];
  onGo: (section: SectionId) => void;
  onClose: () => void;
}) {
  return (
    <Sheet labelledBy="minimum-title" describedBy="minimum-desc" onClose={onClose}>
      <SheetBody>
        <div className="pr-xl">
          <p className="font-label-caps text-label-caps uppercase text-primary">Almost there</p>
          <h2 id="minimum-title" className="text-headline-md text-on-surface mt-sm">
            Add these to continue
          </h2>
          <p id="minimum-desc" className="text-body-sm text-on-surface-variant mt-xs">
            A résumé needs these at minimum. Achievements, certifications, languages and the
            other extras are optional.
          </p>
        </div>
        <ul className="flex flex-col gap-xs">
          {gaps.map((g, i) => (
            <li key={g.label}>
              <button
                type="button"
                onClick={() => onGo(g.section)}
                data-autofocus={i === 0 ? true : undefined}
                className={`flex w-full items-center gap-sm rounded-xl border border-outline-variant/30 px-md py-sm text-left transition-colors hover:border-primary/40 hover:bg-surface-container-low ${FOCUS_RING}`}
              >
                <WarningCircle size={18} className="shrink-0 text-error" />
                <span className="flex-1 text-label-md text-on-surface">{g.label}</span>
                <span className="flex items-center gap-xs text-label-sm text-primary">
                  Add <ArrowRight size={14} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </SheetBody>
    </Sheet>
  );
}
