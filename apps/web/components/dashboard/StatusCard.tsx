"use client";
import { ArrowRight } from "@phosphor-icons/react";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { FOCUS_RING } from "@/lib/focus";

/**
 * One fact about the search: its name, one sentence, where to go, and a
 * picture of the figure. The picture leads on a phone, where two cards share
 * a row, and sits beside the text from a tablet up.
 *
 * A clickable card is a div with role="button", never a <button>: it holds
 * the InfoTooltip's own <button>, and the HTML parser won't nest buttons.
 * The server-rendered page came apart at that point, hydration failed, and a
 * stray copy of the dashboard was left above the real one.
 */
export function StatusCard({
  label,
  tooltip,
  detail,
  cta,
  visual,
  below,
  wide = false,
  ready,
  onOpen,
}: {
  label: string;
  tooltip: string;
  detail: string;
  cta: string;
  visual: React.ReactNode;
  /** Runs the full width under the rest (the stages bar). */
  below?: React.ReactNode;
  /** Takes the whole row below a laptop, laid out as it is on one. */
  wide?: boolean;
  ready: boolean;
  onOpen: () => void;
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
      className={`group flex min-w-0 cursor-pointer flex-col gap-3 rounded-2xl border border-line bg-surface-container-lowest p-3 transition-[border-color,box-shadow] duration-150 hover:border-outline-variant hover:shadow-md sm:p-lg ${wide ? "max-lg:col-span-2" : ""} ${FOCUS_RING}`}
    >
      <div
        className={`flex min-w-0 flex-1 gap-sm sm:flex-row sm:justify-between sm:gap-md ${wide ? "justify-between" : "flex-col"}`}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-xs text-label-md font-semibold text-on-surface">
            {label}
            <InfoTooltip text={tooltip} />
          </span>
          {ready ? (
            <span className="mt-1 text-label-sm font-normal text-on-surface-variant">{detail}</span>
          ) : (
            <span aria-hidden className="mt-1 flex items-center text-label-sm">
              &#8203;
              <span className="skeleton h-[0.8em] w-24 rounded-full" />
            </span>
          )}
          <span className="mt-auto hidden items-center gap-xs pt-3 text-label-sm font-semibold text-primary sm:flex">
            {cta}
            <ArrowRight
              size={14}
              className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </span>
        </div>
        <div
          className={`flex shrink-0 items-center sm:h-16 sm:self-center ${wide ? "h-10 self-center" : "h-14 max-sm:order-first"}`}
        >
          {ready ? visual : <span aria-hidden className="skeleton h-14 w-14 rounded-full sm:h-16 sm:w-16" />}
        </div>
      </div>
      {ready && below}
    </div>
  );
}

/** A share of 100 as a ring with the figure inside; green once complete. */
export function Ring({ value, text }: { value: number; text: string }) {
  const r = 28;
  const round = 2 * Math.PI * r;
  return (
    <span className="relative grid h-14 w-14 place-items-center sm:h-16 sm:w-16">
      <svg
        aria-hidden
        viewBox="0 0 64 64"
        className="absolute inset-0 h-full w-full -rotate-90"
        fill="none"
        strokeWidth={5}
      >
        <circle cx="32" cy="32" r={r} stroke="var(--color-surface-container-high)" />
        {value > 0 && (
          <circle
            cx="32"
            cy="32"
            r={r}
            stroke={value >= 100 ? "var(--color-success)" : "var(--color-primary)"}
            strokeLinecap="round"
            strokeDasharray={`${(round * Math.min(value, 100)) / 100} ${round}`}
          />
        )}
      </svg>
      <span className="text-label-md font-semibold tabular text-on-surface">{text}</span>
    </span>
  );
}

/** A share of 100 climbing through five steps of 20, the way interview
 *  readiness is counted. */
export function Steps({ value, text }: { value: number; text: string }) {
  return (
    <span className="flex flex-col gap-1.5 sm:items-end">
      <span aria-hidden className="flex items-end gap-1">
        {[0, 1, 2, 3, 4].map((i) => {
          const filled = Math.max(0, Math.min(1, (value - i * 20) / 20));
          return (
            <span
              key={i}
              className="relative w-2.5 overflow-hidden rounded-[3px] bg-surface-container-high"
              style={{ height: 12 + i * 5 }}
            >
              <span className="absolute inset-x-0 bottom-0 bg-primary" style={{ height: `${filled * 100}%` }} />
            </span>
          );
        })}
      </span>
      <span className="text-label-md font-semibold leading-none tabular text-on-surface">{text}</span>
    </span>
  );
}

/** A plain count. */
export function Figure({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-display text-[34px] font-semibold leading-none tracking-[-0.03em] tabular text-on-surface">
      {children}
    </span>
  );
}
