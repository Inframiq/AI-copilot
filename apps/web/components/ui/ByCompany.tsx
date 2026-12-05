import Image from "next/image";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { COMPANY } from "@/lib/company";

/**
 * "by Inframiq" under the KripaX wordmark, so the company that owns and runs
 * KripaX is named wherever the logo is. Hovering shows the full legal name.
 */
export function ByCompany({ className = "" }: { className?: string }) {
  return (
    <span
      data-testid="by-company"
      title={COMPANY.legalName}
      className={`block whitespace-nowrap text-[10px] leading-3 tracking-wide text-on-surface-variant ${className}`}
    >
      by <span className="font-semibold text-on-surface">{COMPANY.shortName}</span>
    </span>
  );
}

/**
 * The KripaX wordmark with its Beta badge and, under it, "by Inframiq": one
 * lockup for every header and footer that shows the logo.
 */
export function WordmarkLockup({ width, height, priority = false }: { width: number; height: number; priority?: boolean }) {
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="flex items-center gap-xs">
        <Image src="/brand/logo-wordmark.png" alt="KripaX" width={width} height={height} priority={priority} />
        <BetaBadge />
      </span>
      <ByCompany className="pl-0.5" />
    </span>
  );
}
