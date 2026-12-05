import Image from "next/image";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { COMPANY } from "@/lib/company";

/**
 * Where the lettering sits in /brand/logo-wordmark.png (1419 x 314): the K
 * mark fills the left edge, "KripaX" starts 362px in and ends at 1250px, and
 * the rest is empty. As fractions of the image's width.
 */
export const WORDMARK_TEXT_START = 362 / 1419;
const WORDMARK_EMPTY_RIGHT = (1419 - 1250) / 1419;

/**
 * "by Inframiq" under the KripaX wordmark, so the company that owns and runs
 * KripaX is named wherever the logo is. Hovering shows the full legal name.
 */
export function ByCompany({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span
      data-testid="by-company"
      title={COMPANY.legalName}
      style={style}
      className={`block whitespace-nowrap leading-none tracking-wide text-on-surface-variant ${className}`}
    >
      by <span className="font-semibold text-on-surface">{COMPANY.shortName}</span>
    </span>
  );
}

/**
 * The KripaX wordmark with its Beta badge and, under it, "by Inframiq": one
 * lockup for every header and footer that shows the logo. The line starts
 * where the lettering starts, beside the K mark, and the badge sits a small
 * gap after the X rather than after the image's empty right edge.
 */
export function WordmarkLockup({ width, height, priority = false }: { width: number; height: number; priority?: boolean }) {
  const textStart = Math.round(width * WORDMARK_TEXT_START);
  const emptyRight = Math.round(width * WORDMARK_EMPTY_RIGHT);
  return (
    <span className="flex flex-col items-start gap-[3px]">
      <span className="flex items-center">
        <Image src="/brand/logo-wordmark.png" alt="KripaX" width={width} height={height} priority={priority} />
        <BetaBadge style={{ marginLeft: 8 - emptyRight }} />
      </span>
      <ByCompany className={height >= 34 ? "text-[12px]" : "text-[10px]"} style={{ paddingLeft: textStart }} />
    </span>
  );
}
