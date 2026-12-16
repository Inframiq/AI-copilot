"use client";
import { BTN_SECONDARY, BTN_SM, FIELD, PANEL } from "@/components/ui/controls";
import { Plus } from "@phosphor-icons/react";
import { InfoTooltip } from "@/components/ui/InfoTooltip";

// The Profile page's shared look, used by the page and the section editors
// beside it (ProfileSections.tsx).

export function SectionHeader({ title, info, onAdd, addLabel, action }: {
  title: string; info?: string; onAdd?: () => void; addLabel?: string;
  /** Anything else for the header's right side (a section's Remove). */
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-sm mb-md min-h-8">
      <h2 data-section-title={title} className="flex min-w-0 items-center gap-xs text-headline-md text-on-surface">
        {title}
        {info && <InfoTooltip text={info} />}
      </h2>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className={`${BTN_SECONDARY} ${BTN_SM}`}
        >
          <Plus size={14} weight="bold" />
          <span className="sm:hidden">Add</span>
          <span className="hidden sm:inline">{addLabel ?? "Add"}</span>
        </button>
      )}
      {action}
    </div>
  );
}

export const cardCls = `${PANEL} p-md sm:p-lg`;

export const inputCls = `${FIELD} w-full px-3 py-[9px]`;
export const textareaCls = `${inputCls} resize-none`;
// A field with an icon drawn at its left.
export const iconInputCls = `${FIELD} w-full py-[9px] pl-10 pr-3`;
export const fieldLabelCls = "flex items-center gap-xs text-label-caps text-on-surface";
