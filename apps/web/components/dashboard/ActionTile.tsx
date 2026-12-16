import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { CARD_LINK } from "@/components/ui/controls";

/** Each card's colour: its ground, its accent and the accent's pale partner.
 *  The first three run along the logo (cobalt, violet, sky); the last is the
 *  app's one warm colour. */
const tone = (ground: string, accent: string, wash: string) =>
  ({ "--ground": ground, "--accent": accent, "--wash": wash }) as CSSProperties;
export const TONES = {
  cobalt: tone("#e5ebff", "#2952ff", "#d5dfff"),
  violet: tone("#ece7ff", "#6a4df5", "#e0d8ff"),
  sky: tone("#dcf1fc", "#0b87d6", "#cde9f9"),
  amber: tone("#fdeedd", "#e07a2c", "#fbdfc3"),
};

/**
 * A way in: what it does, a word on where it leads, and a picture of the
 * work. A link, or a button when something happens on the click.
 */
export function ActionTile({
  title,
  note,
  tone,
  scene,
  href,
  onClick,
  className = "",
}: {
  title: string;
  note: string;
  tone: keyof typeof TONES;
  scene: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
}) {
  const tile = `group relative isolate flex h-[168px] w-full min-w-0 flex-col items-start justify-between overflow-hidden rounded-2xl bg-(--ground) p-3 text-left sm:h-[148px] sm:p-lg ${CARD_LINK} ${className}`;
  const body = (
    <>
      <span className="min-w-0">
        <span className="block font-display text-[15px] font-semibold leading-tight tracking-[-0.015em] text-on-primary-fixed 2xs:whitespace-nowrap sm:text-[17px] xl:text-[18px]">
          {title}
        </span>
        <span className="mt-1 block text-label-sm font-medium text-on-primary-fixed/75">{note}</span>
      </span>
      <span
        aria-hidden
        className="grid h-8 w-8 max-2xs:hidden place-items-center rounded-full bg-white text-on-primary-fixed shadow-sm transition-colors duration-200 group-hover:bg-(--accent) group-hover:text-white sm:h-9 sm:w-9"
      >
        <ArrowRight size={16} weight="bold" />
      </span>
      <span className="pointer-events-none absolute -bottom-2 -right-1 -z-10 w-[122px] sm:w-[138px] xl:w-[178px]">
        {scene}
      </span>
    </>
  );
  return href ? (
    <Link href={href} style={TONES[tone]} className={tile}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} style={TONES[tone]} className={tile}>
      {body}
    </button>
  );
}
