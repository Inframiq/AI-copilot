import type { ReactNode } from "react";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { Tip } from "@/components/analytics/Tip";

/** A section's title and the line under it, with its main control beside them. */
export function TabHeader({ title, note, aside }: { title: string; note?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-lg gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-headline-xl text-on-surface">{title}</h1>
        {note && <div className="mt-1 max-w-[44rem] text-body-sm text-on-surface-variant sm:text-body-md">{note}</div>}
      </div>
      {aside}
    </header>
  );
}

const PILL = {
  plain: "bg-surface-container text-on-surface-variant",
  blue: "bg-primary-fixed text-on-primary-fixed",
  green: "bg-success-container text-on-success-container",
  red: "bg-error-container text-error",
  amber: "bg-tertiary-container text-on-tertiary-container",
} as const;

export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return (
    <span className={`inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-label-sm font-medium ${PILL[tone]}`}>
      {children}
    </span>
  );
}

/** Two letters for a person: from the name, or the email without one. */
export function Initials({ name, email, strong = false, large = false }: {
  name?: string | null;
  email?: string | null;
  /** Someone who pays. */
  strong?: boolean;
  large?: boolean;
}) {
  const words = (name ?? email ?? "?").trim().split(/\s+/);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2);
  return (
    <span
      aria-hidden
      // Drawn, not text: it repeats the name beside it.
      data-letters={letters.toUpperCase()}
      className={`grid shrink-0 place-items-center rounded-full font-semibold before:content-[attr(data-letters)] ${
        large ? "h-12 w-12 text-label-md" : "h-9 w-9 text-label-sm"
      } ${strong ? "bg-[#0b1f5c] text-white" : "bg-surface-container text-on-surface-variant"}`}
    />
  );
}

/** One figure in a row of them: what it is, the number, and one more fact. */
export function Figure({ label, value, note, info, big = false }: {
  label: string;
  value: string | number;
  note?: ReactNode;
  info?: string;
  big?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-label-md font-normal opacity-75">{label}</span>
      <span className={`mt-1.5 font-display font-semibold leading-none tracking-[-0.03em] tabular ${big ? "text-[44px] sm:text-[60px]" : "text-[28px] sm:text-[34px]"}`}>
        {value}
      </span>
      {note !== undefined && <span className="mt-2 text-label-sm font-normal opacity-75">{note}</span>}
      {info && <span className="mt-1"><InfoTooltip text={info} /></span>}
    </div>
  );
}

export interface Bar {
  key: string;
  /** The day, or the week, in words. */
  label: string;
  value: number;
}

/** One bar a day. One series, so one colour: the last bar is today's. */
export function DayBars({ bars, show, name, onDark = false, className = "h-36" }: {
  bars: Bar[];
  /** A value as it is read out. */
  show: (value: number) => string;
  name: string;
  onDark?: boolean;
  className?: string;
}) {
  const max = Math.max(...bars.map((b) => b.value));
  const top = bars.find((b) => b.value === max);
  const quiet = onDark ? "text-white/70" : "text-on-surface-variant";
  if (bars.length === 0) return null;
  return (
    <figure aria-label={name} className="min-w-0">
      <p className={`mb-sm text-right text-caption font-normal ${quiet}`}>
        {max > 0 && top ? `Highest: ${show(max)}, ${top.label}` : "Nothing in this period"}
      </p>
      <ul className={`flex items-end border-b ${onDark ? "border-white/25" : "border-outline-variant"} ${className}`}>
        {bars.map((b, i) => (
          <li key={b.key} className="group flex h-full min-w-0 flex-1 flex-col justify-end px-px">
            <span className="sr-only">{`${b.label}: ${show(b.value)}`}</span>
            <span
              aria-hidden
              className="relative mx-auto block w-full max-w-7"
              style={{ height: b.value > 0 ? `max(3px, ${(b.value / max) * 100}%)` : 0 }}
            >
              <span
                className={`block h-full rounded-t-[4px] transition-colors duration-150 ${
                  onDark
                    ? i === bars.length - 1 ? "bg-white" : "bg-[#7f9bff] group-hover:bg-white"
                    : i === bars.length - 1 ? "bg-primary" : "bg-[#9db0ff] group-hover:bg-primary"
                }`}
              />
              <Tip at={((i + 0.5) / bars.length) * 100}>
                <span className="font-semibold">{show(b.value)}</span>
                <span className="opacity-80">{b.label}</span>
              </Tip>
            </span>
          </li>
        ))}
      </ul>
      <div aria-hidden className={`mt-1.5 flex justify-between text-caption font-normal ${quiet}`}>
        <span>{bars[0].label}</span>
        {bars.length > 1 && <span>{bars[bars.length - 1].label}</span>}
      </div>
    </figure>
  );
}

/** What a list says with nothing in it, or when it couldn't be read. */
export function Nothing({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-outline-variant px-md py-xl text-center text-body-md text-on-surface-variant">
      {children}
    </p>
  );
}
