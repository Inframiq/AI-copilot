import Image from "next/image";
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
      className={`block whitespace-nowrap leading-none tracking-wide text-on-surface-variant ${className}`}
    >
      by <span className="font-semibold text-on-surface">{COMPANY.shortName}</span>
    </span>
  );
}

/**
 * The KripaX wordmark with "by Inframiq" under it: one lockup for every
 * header and footer that shows the logo. The line starts flush with the
 * K mark's left edge.
 */
export function WordmarkLockup({ width, height, priority = false }: { width: number; height: number; priority?: boolean }) {
  return (
    <span className="flex flex-col items-start gap-1.5">
      <Image src="/brand/logo-wordmark.png" alt="KripaX" width={width} height={height} priority={priority} />
      <ByCompany className={height >= 34 ? "text-[12px]" : "text-[10px]"} />
    </span>
  );
}
