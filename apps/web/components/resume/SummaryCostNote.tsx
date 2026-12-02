import { Sparkle } from "@phosphor-icons/react";
import { WRITE_SUMMARY_CREDITS } from "@/lib/missing-summary";

/** Shown before the click that writes a missing summary: what it costs. */
export function SummaryCostNote({ action, className = "" }: {
  /** What the click does: "Saving", "Exporting", "Creating". */
  action: string;
  className?: string;
}) {
  return (
    <p data-testid="summary-cost" role="status" className={`flex items-center gap-xs text-caption text-on-surface ${className}`}>
      <Sparkle size={14} className="shrink-0 text-primary" />
      {action} writes the missing summary: uses {WRITE_SUMMARY_CREDITS} credits.
    </p>
  );
}
