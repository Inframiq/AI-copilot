"use client";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { SEGMENTS, segment } from "@/components/ui/controls";
import { WORDINGS } from "@/lib/cover-letter";

/** How the letter is worded: one of three. Choosing writes nothing; the
 *  button beside it does, and says what it costs. */
export function Wording({
  value,
  onChange,
  onStage = false,
}: {
  value: number;
  onChange: (level: number) => void;
  /** On a coloured stage. */
  onStage?: boolean;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-xs">
      <legend className="contents">
        <span className={`flex items-center gap-xs text-label-md font-medium ${onStage ? "text-white" : "text-on-surface"}`}>
          Humanize level
          {!onStage && (
            <InfoTooltip text="Natural stays close to a person's own voice. ATS Max puts the job's exact terms first, which can read a bit more mechanical." />
          )}
        </span>
      </legend>
      <div className={onStage ? "flex gap-0.5 rounded-lg bg-white/15 p-0.5" : SEGMENTS}>
        {WORDINGS.map(({ level, label }) => {
          const active = level === value;
          return (
            <button
              key={level}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(level)}
              className={
                onStage && !active
                  ? "flex h-8 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-md px-sm text-label-sm font-medium text-white/85 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  : segment(active)
              }
            >
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
