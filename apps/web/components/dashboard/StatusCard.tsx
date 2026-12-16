"use client";
import { ArrowRight } from "@phosphor-icons/react";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { PageThumb } from "@/components/ui/PageThumb";
import { CARD_LINK, PANEL } from "@/components/ui/controls";

/**
 * One fact about the search. The cards share this frame, its name on the left
 * and where it opens on the right; the body is each fact's own picture.
 *
 * A clickable card is a div with role="button", never a <button>: it holds
 * the InfoTooltip's own <button>, and the HTML parser won't nest buttons.
 * The server-rendered page came apart at that point, hydration failed, and a
 * stray copy of the dashboard was left above the real one.
 */
export function StatusCard({
  label,
  tooltip,
  opens,
  wide = false,
  ready,
  onOpen,
  children,
}: {
  label: string;
  tooltip: string;
  opens: string;
  /** Takes the whole row below a laptop; the others go two to a row. */
  wide?: boolean;
  ready: boolean;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        // Keys pressed on the info icon inside are its own.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={`group flex min-w-0 cursor-pointer flex-col gap-3 p-3 sm:gap-md sm:p-lg ${PANEL} ${CARD_LINK} ${wide ? "max-lg:col-span-2" : ""}`}
    >
      <div className="@container flex min-w-0 items-center justify-between gap-sm">
        <span className="flex min-w-0 items-center gap-xs text-label-md font-semibold text-on-surface sm:whitespace-nowrap">
          <span className={wide ? "" : "max-2xs:w-min"}>{label}</span>
          <InfoTooltip text={tooltip} />
        </span>
        <Opens className={wide ? "" : "max-sm:hidden"}>
          {/* Where the name and this don't both fit, the arrow says it. */}
          <span className="@max-[270px]:sr-only">{opens}</span>
        </Opens>
      </div>
      {ready ? (
        children
      ) : (
        <span aria-hidden className="flex h-16 items-center gap-md">
          <span className="skeleton h-12 w-12 shrink-0 rounded-full" />
          <span className="skeleton h-3 w-24 max-w-[50%] rounded-full" />
        </span>
      )}
    </div>
  );
}

/** Where a card goes: quiet until the card is hovered. */
export function Opens({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={`flex shrink-0 items-center gap-xs whitespace-nowrap text-caption font-medium text-on-surface-variant transition-colors duration-150 group-hover:text-primary ${className}`}
    >
      {children}
      <ArrowRight
        size={14}
        className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none"
      />
    </span>
  );
}

const DETAIL = "text-label-sm font-normal text-on-surface-variant";
const NUMBER = "font-display font-semibold leading-none tracking-[-0.03em] tabular text-on-surface";

/** Profile Health: how much of the whole is there, and the next step. */
export function Completion({ value, detail }: { value: number | null; detail: string }) {
  const r = 29;
  const round = 2 * Math.PI * r;
  const share = Math.min(value ?? 0, 100);
  return (
    <span className="flex min-w-0 flex-1 gap-sm max-sm:flex-col sm:items-center sm:gap-md">
      <span className="relative grid h-16 w-16 shrink-0 place-items-center">
        <svg
          aria-hidden
          viewBox="0 0 64 64"
          fill="none"
          strokeWidth={6}
          className="absolute inset-0 h-full w-full -rotate-90"
        >
          <circle cx="32" cy="32" r={r} className="stroke-primary-fixed" />
          {share > 0 && (
            <circle
              cx="32"
              cy="32"
              r={r}
              strokeLinecap="round"
              strokeDasharray={`${(round * share) / 100} ${round}`}
              className="stroke-primary"
            />
          )}
        </svg>
        <span className="text-label-md font-semibold tabular text-on-surface">{value == null ? "-" : `${value}%`}</span>
      </span>
      <span className="min-w-0 text-pretty text-label-md font-medium text-on-surface">{detail}</span>
    </span>
  );
}

/** Interview Readiness: five steps of 20, the way it is counted. */
export function Readiness({ value, detail }: { value: number; detail: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-3 max-sm:justify-between">
      <span className="flex min-w-0 gap-x-sm gap-y-1.5 max-sm:flex-col sm:items-baseline sm:justify-between">
        <span className={`text-[28px] ${NUMBER}`}>{value}%</span>
        <span className={`min-w-0 text-pretty sm:text-right ${DETAIL}`}>{detail}</span>
      </span>
      <span aria-hidden className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-primary-fixed">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${Math.max(0, Math.min(1, (value - i * 20) / 20)) * 100}%` }}
            />
          </span>
        ))}
      </span>
    </span>
  );
}

/** Active Applications: the count first, then where they stand. */
export function Count({ value, detail, children }: { value: number; detail: string; children?: React.ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col gap-3">
      <span className="flex min-w-0 items-baseline gap-sm">
        <span className={`text-[40px] ${NUMBER}`}>{value}</span>
        <span className={DETAIL}>{detail}</span>
      </span>
      {children}
    </span>
  );
}

const PILED =
  "absolute bottom-0 left-1/2 -ml-[18px] origin-bottom transition-transform duration-200 ease-out motion-reduce:transition-none";

/** Resumes Made: the count beside the pages themselves, a small pile that
 *  opens a little on hover. */
export function Made({ total, detail }: { total: number; detail: string }) {
  return (
    <span className="flex min-w-0 items-end justify-between gap-md">
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className={`text-[28px] ${NUMBER}`}>{total}</span>
        <span className={DETAIL}>{detail}</span>
      </span>
      <span aria-hidden className="relative h-[52px] w-[84px] shrink-0">
        {total > 2 && (
          <PageThumb
            plain
            className={`${PILED} -translate-x-3.5 -rotate-[10deg] group-hover:-translate-x-4 group-hover:-rotate-[13deg]`}
          />
        )}
        {total > 1 && (
          <PageThumb
            plain
            className={`${PILED} translate-x-3.5 rotate-[10deg] group-hover:translate-x-4 group-hover:rotate-[13deg]`}
          />
        )}
        <PageThumb accent={total > 0} className={PILED} />
      </span>
    </span>
  );
}
