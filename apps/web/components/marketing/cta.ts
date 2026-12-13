/**
 * The landing page's type scale and buttons, in one place so every section
 * draws from the same few styles (palette in globals.css, `.kx-mk`).
 */

const DISPLAY = "font-[family-name:var(--font-geist)]";

/** Small uppercase section labels, in mono. */
export const EYEBROW =
  "font-[family-name:var(--font-geist-mono)] text-[12px] font-medium uppercase tracking-[0.14em]";

/** Section headlines. */
export const H2 = `${DISPLAY} text-[clamp(34px,4.6vw,60px)] font-semibold leading-[1.02] tracking-[-0.038em]`;

/** Headlines inside a section. */
export const H3 = `${DISPLAY} text-[clamp(24px,2.4vw,32px)] font-semibold leading-[1.1] tracking-[-0.025em]`;

/** Supporting paragraphs. */
export const LEAD = "text-[17px] leading-[1.6] sm:text-[19px]";

/** Every figure and date: the page's own font with digits of one width (a
 * lone step number in DISPLAY_FONT doesn't need it). Never MONO, and never
 * "01": both read as a template, not as a product (the user, 2026-12-13).
 * Guarded by no-mono-figures.test.ts. */
export const FIGURE = "tabular-nums";

/** Small labels in words, and text shown as code. */
export const MONO = "font-[family-name:var(--font-geist-mono)]";

export const DISPLAY_FONT = DISPLAY;

/** Illustrative-example labels on demos. */
export const EXAMPLE_TAG = `${MONO} text-[11px] uppercase tracking-[0.12em]`;

const BASE =
  "relative inline-flex items-center justify-center gap-xs rounded-full text-[15px] font-semibold whitespace-nowrap " +
  "transition-[background-color,color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] " +
  "active:scale-[0.98] motion-reduce:transition-none";

/** The one action: blue fill. */
export const CTA_PRIMARY = `${BASE} bg-[var(--blue)] text-white hover:bg-[#1f43e6] shadow-[0_10px_30px_-12px_rgba(41,82,255,0.7)]`;

/** The alternative: an outline in ink. */
export const CTA_SECONDARY = `${BASE} bg-transparent text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] hover:ring-[var(--ink)]`;

/** On ink sections: white fill. */
export const CTA_ON_DARK = `${BASE} bg-white text-[var(--ink)] hover:bg-[var(--blue-soft)]`;

export const CTA_SIZE_LG = "h-14 px-[28px]";
export const CTA_SIZE_SM = "h-10 px-[18px] text-[14px]";
