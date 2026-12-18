"use client";
import { useState } from "react";
import { CheckCircle, Circle, CircleHalf, X } from "@phosphor-icons/react";
import type { LearningItem } from "@career-copilot/types";
import { BTN_ICON } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { SectionTitle } from "./SectionTitle";

const STATUS: Record<LearningItem["status"], { label: string; icon: typeof Circle; tone: string }> = {
  not_started: { label: "Not started", icon: Circle, tone: "text-on-surface-variant" },
  learning: { label: "Learning", icon: CircleHalf, tone: "text-primary" },
  done: { label: "Done", icon: CheckCircle, tone: "text-on-surface-variant" },
};

/** Rows shown before "Show all". */
const SHOWN = 5;

/** The skills jobs asked for and the profile lacks, each moved along by its
 *  status button. */
export function LearningPath({
  items,
  onCycle,
  onRemove,
}: {
  items: LearningItem[];
  onCycle: (item: LearningItem) => void;
  onRemove: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const done = items.filter((li) => li.status === "done").length;
  return (
    <section aria-labelledby="learning-title" className="flex min-w-0 flex-col">
      <SectionTitle
        id="learning-title"
        info="Skills a job description flagged as missing from your profile. Click a skill's status to move it on: Not started → Learning → Done."
        aside={
          <span className="text-label-sm font-normal tabular text-on-surface-variant">
            {done} of {items.length} done
          </span>
        }
      >
        Learning path
      </SectionTitle>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface-container-lowest">
        <ul className="divide-y divide-line">
          {(all ? items : items.slice(0, SHOWN)).map((item) => {
            const { label, icon: Icon, tone } = STATUS[item.status];
            return (
              <li key={item.id} className="flex min-h-[60px] items-center gap-xs py-2 pl-4 pr-sm sm:py-0 sm:pl-lg sm:pr-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label-md font-normal text-on-surface">{item.skill}</span>
                  {item.source_jd_title && (
                    <span className="block text-caption font-normal text-on-surface-variant max-sm:line-clamp-2 sm:truncate">
                      From: {item.source_jd_title}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => onCycle(item)}
                  title="Change status"
                  className={`tap inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-sm text-caption font-medium transition-colors hover:bg-surface-container ${FOCUS_RING} ${tone}`}
                >
                  <Icon
                    size={16}
                    weight={item.status === "not_started" ? "regular" : "fill"}
                    aria-hidden
                    className={item.status === "done" ? "text-primary" : ""}
                  />
                  {label}
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label="Remove from learning path"
                  title="Remove"
                  className={`${BTN_ICON} hover:bg-error-container hover:text-error`}
                >
                  <X size={14} />
                </button>
              </li>
            );
          })}
        </ul>
        {items.length > SHOWN && (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            aria-expanded={all}
            className={`w-full border-t border-line py-3 text-label-sm font-semibold text-primary transition-colors hover:bg-surface-container-low ${FOCUS_RING} focus-visible:-outline-offset-2`}
          >
            {all ? "Show less" : `Show all ${items.length}`}
          </button>
        )}
      </div>
    </section>
  );
}
