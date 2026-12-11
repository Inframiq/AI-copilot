import type { ReactNode } from "react";
import { DISPLAY_FONT, MONO } from "@/components/marketing/cta";

/**
 * The blog's article type: long-form reading sizes on the public site's
 * palette. Server components, so every word is in the page as sent.
 */

/** A section heading; `id` is the anchor the contents list jumps to. */
export function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className={`${DISPLAY_FONT} mt-[72px] scroll-mt-[96px] text-[clamp(26px,3vw,34px)] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)]`}
    >
      {children}
    </h2>
  );
}

export function H3({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className={`${DISPLAY_FONT} mt-[40px] scroll-mt-[96px] text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[var(--ink)] sm:text-[22px]`}
    >
      {children}
    </h3>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-md text-[17px] leading-[1.75] text-[var(--ink-2)] sm:text-[18px]">{children}</p>;
}

/** An inline numbered citation that jumps to its entry in the references. */
export function Cite({ n }: { n: number | number[] }) {
  const ns = Array.isArray(n) ? n : [n];
  return (
    <span className={`${MONO} whitespace-nowrap text-[0.78em] text-[var(--slate)]`}>
      [
      {ns.map((k, i) => (
        <span key={k}>
          {i > 0 && ", "}
          <a
            href={`#ref-${k}`}
            aria-label={`Reference ${k}`}
            className="text-[var(--blue)] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
          >
            {k}
          </a>
        </span>
      ))}
      ]
    </span>
  );
}

/** A set-apart note: a myth and what the evidence says instead. */
export function Callout({ label, children }: { label: string; children: ReactNode }) {
  return (
    <aside className="mt-lg rounded-[12px] bg-[var(--mist)] px-md py-md sm:px-lg sm:py-lg">
      <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--blue)]`}>{label}</p>
      <div className="[&>p:first-of-type]:mt-xs">{children}</div>
    </aside>
  );
}
