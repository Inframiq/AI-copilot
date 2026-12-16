"use client";
import * as RadixSlider from "@radix-ui/react-slider";
import { InfoTooltip } from "@/components/ui/InfoTooltip";

export function HumanizeSlider({
  value,
  onChange,
  onCommit,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  // Fires once when the user releases the drag (Radix's onValueCommit),
  // distinct from onChange which fires on every tick during the drag.
  // Optional — existing call sites that only need live value updates
  // (EditorPanel/TailoringForm) are unaffected if they omit it.
  onCommit?: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-sm">
      <div className="flex justify-between items-center">
        <span className="text-label-md text-on-surface flex items-center gap-xs">
          Humanize Level
          <InfoTooltip text="Lower keeps your bullets close to their original wording. Higher leans harder into matching this JD's exact keywords, which can read a bit more mechanical." />
        </span>
        <span className="text-label-md font-semibold tabular text-on-surface">{value}</span>
      </div>
      <div className="flex items-center justify-between text-caption text-on-surface-variant">
        <span>Natural</span>
        <span>ATS Max</span>
      </div>
      <RadixSlider.Root
        value={[value]}
        onValueChange={([v]) => onChange(v)}
        onValueCommit={([v]) => onCommit?.(v)}
        min={0}
        max={100}
        step={5}
        disabled={disabled}
        className="relative flex items-center w-full h-5 data-[disabled]:opacity-50"
      >
        <RadixSlider.Track className="relative h-1.5 grow rounded-full bg-surface-container-highest">
          <RadixSlider.Range className="absolute bg-primary rounded-full h-full" />
        </RadixSlider.Track>
        <RadixSlider.Thumb aria-label="Humanize level" className="block h-5 w-5 cursor-pointer rounded-full border-2 border-primary bg-surface-container-lowest shadow-sm focus:outline-none focus-visible:ring-3 focus-visible:ring-primary/25" />
      </RadixSlider.Root>
    </div>
  );
}
