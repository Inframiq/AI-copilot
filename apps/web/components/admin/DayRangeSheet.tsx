"use client";
import { useId, useState } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { BTN_ICON, BTN_MD, BTN_PRIMARY } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";

export interface DayRange {
  start: string; // YYYY-MM-DD
  end: string;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Plain calendar days, worked out in UTC so no time zone can move one.
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const show = (day: string, options: Intl.DateTimeFormatOptions) =>
  utc(day).toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });

/** "9 Dec 2026" */
export const dayLabel = (day: string) => show(day, { day: "numeric", month: "short", year: "numeric" });

export const rangeLabel = ({ start, end }: DayRange) =>
  start === end ? dayLabel(start) : `${dayLabel(start)} to ${dayLabel(end)}`;

/** Today's date in India, the calendar Analytics counts by. */
export const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** The days of a month ("2026-12"), with blanks to start it on its weekday. */
function monthDays(month: string): (string | null)[] {
  const first = utc(`${month}-01`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const blanks = (first.getUTCDay() + 6) % 7;
  return [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
}

function shiftMonth(month: string, by: number): string {
  const d = utc(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

/**
 * Picks a period on a calendar: the first day, then the last. One day alone
 * is a period too. Nothing before `min` (no records) or after `max` (today).
 */
export function DayRangeSheet({ value, min, max, onPick, onClose }: {
  value: DayRange | null;
  min: string;
  max: string;
  onPick: (range: DayRange) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [start, setStart] = useState(value?.start ?? null);
  const [end, setEnd] = useState(value?.end ?? null);
  const [month, setMonth] = useState((value?.end ?? max).slice(0, 7));
  const monthName = show(`${month}-01`, { month: "long", year: "numeric" });

  function pick(day: string) {
    // A finished period, or a day before the first one, starts over.
    if (!start || end || day < start) {
      setStart(day);
      setEnd(null);
    } else {
      setEnd(day);
    }
  }

  const last = end ?? start;
  return (
    <Sheet labelledBy={titleId} onClose={onClose}>
      <SheetBody>
        <SheetHeader eyebrow="Analytics" titleId={titleId} title="Custom period" />
        <div className="flex items-center justify-between gap-sm">
          <button
            type="button"
            aria-label="Month before"
            disabled={month <= min.slice(0, 7)}
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className={`${BTN_ICON} disabled:cursor-not-allowed disabled:opacity-35`}
          >
            <CaretLeft size={18} />
          </button>
          <span aria-live="polite" className="text-label-md font-semibold text-on-surface">{monthName}</span>
          <button
            type="button"
            aria-label="Month after"
            disabled={month >= max.slice(0, 7)}
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className={`${BTN_ICON} disabled:cursor-not-allowed disabled:opacity-35`}
          >
            <CaretRight size={18} />
          </button>
        </div>
        <div>
          <div aria-hidden className="grid grid-cols-7 text-center text-label-sm text-on-surface-variant">
            {WEEKDAYS.map((d) => <span key={d} className="py-xs">{d}</span>)}
          </div>
          <div role="group" aria-label={`Days of ${monthName}`} className="grid grid-cols-7 gap-y-0.5">
            {monthDays(month).map((day, i) => {
              if (!day) return <span key={`blank-${i}`} />;
              const edge = day === start || day === end;
              const inside = !!start && !!last && day >= start && day <= last;
              const look = edge
                ? "rounded-lg bg-primary font-semibold text-on-primary"
                : inside
                  ? "bg-primary/10 text-on-surface"
                  : "rounded-lg text-on-surface enabled:hover:bg-surface-container";
              return (
                <button
                  key={day}
                  type="button"
                  disabled={day < min || day > max}
                  aria-pressed={inside}
                  aria-label={dayLabel(day)}
                  onClick={() => pick(day)}
                  className={`h-10 text-label-md tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${FOCUS_RING} ${look}`}
                >
                  {Number(day.slice(8))}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center justify-between gap-sm border-t border-line pt-md">
          <p role="status" className="text-body-sm text-on-surface-variant">
            {!start ? "Pick the first day." : end ? rangeLabel({ start, end }) : `${dayLabel(start)}. Pick the last day, or show one day.`}
          </p>
          <button
            type="button"
            disabled={!start}
            onClick={() => {
              if (!start) return;
              onPick({ start, end: end ?? start });
              onClose();
            }}
            className={`${BTN_PRIMARY} ${BTN_MD}`}
          >
            Show
          </button>
        </div>
      </SheetBody>
    </Sheet>
  );
}
