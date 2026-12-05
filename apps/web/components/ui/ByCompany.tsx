import Image from "next/image";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { COMPANY } from "@/lib/company";

/**
 * /brand/logo-wordmark.png is 1419 x 314: the K mark starts at its left edge
 * and "KripaX" ends 1250px in; the rest, on the right, is empty.
 */
const WORDMARK_EMPTY_RIGHT = (1419 - 1250) / 1419;

/**
 * "by Inframiq" under the KripaX wordmark, so the company that owns and runs
 * KripaX is named wherever the logo is. Hovering shows the full legal name.
 */
export function ByCompany({ className = "" }: { className?: string }) {
  return (
    <span
      data-testid="by-company"
      title={COMPANY.legalName}
      className={`block whitespace-nowrap leading-none tracking-wide text-on-surface-variant ${className}`}
    >
      by <span className="font-semibold text-on-surface">{COMPANY.shortName}</span>
    </span>
  );
}

/**
 * The KripaX wordmark with its Beta badge and, under it, "by Inframiq": one
 * lockup for every header and footer that shows the logo. The line starts
 * flush with the K mark's left edge, and the badge sits a small gap after
 * the X rather than after the image's empty right edge.
 */
export function WordmarkLockup({ width, height, priority = false }: { width: number; height: number; priority?: boolean }) {
  const emptyRight = Math.round(width * WORDMARK_EMPTY_RIGHT);
  return (
    <span className="flex flex-col items-start gap-[3px]">
      <span className="flex items-center">
        <Image src="/brand/logo-wordmark.png" alt="KripaX" width={width} height={height} priority={priority} />
        <BetaBadge style={{ marginLeft: 8 - emptyRight }} />
      </span>
      <ByCompany className={height >= 34 ? "text-[12px]" : "text-[10px]"} />
    </span>
  );
}
