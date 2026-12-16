import type { CSSProperties } from "react";

/** The ground each section's scene stands on, with its accent. */
const TONES = {
  mint: ["#e6f5ec", "#1f9d57", "#c9ecd6"],
  air: ["#e3ebff", "#2952ff", "#cbd8ff"],
  sky: ["#dcf1fc", "#0b87d6", "#bfe3f8"],
  amber: ["#fdeedd", "#e07a2c", "#fad9b8"],
  stone: ["#eff1f7", "#2952ff", "#dbe1f2"],
} as const;
export type Tone = keyof typeof TONES;

export const toneStyle = (tone: Tone) =>
  ({ "--ground": TONES[tone][0], "--accent": TONES[tone][1], "--wash": TONES[tone][2] }) as CSSProperties;

/**
 * A section with nothing in it yet: a wide picture of what will be there
 * (components/ui/empty-scenes), then the fact and the step that fills it.
 * `fill` lets the picture take the height of the panel beside it.
 */
export function EmptyStage({
  scene,
  tone,
  title,
  children,
  action,
  fill = false,
  small = false,
  status = false,
}: {
  scene: React.ReactNode;
  tone: Tone;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  fill?: boolean;
  small?: boolean;
  /** Something is under way: read out as it changes. */
  status?: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div
        aria-hidden
        style={toneStyle(tone)}
        className={`relative overflow-hidden rounded-xl bg-(--ground) ${
          small ? "h-36" : fill ? "min-h-44 grow sm:min-h-56" : "h-44 sm:h-60"
        }`}
      >
        {scene}
      </div>
      <div
        role={status ? "status" : undefined}
        className="flex flex-col items-center px-md pb-sm pt-md text-center sm:pt-lg"
      >
        <p className={small ? "text-label-md font-semibold text-on-surface" : "text-headline-md text-on-surface"}>
          {title}
        </p>
        {children && <p className="mt-xs max-w-[28rem] text-body-sm text-on-surface-variant">{children}</p>}
        {action && <div className="mt-md">{action}</div>}
      </div>
    </div>
  );
}
