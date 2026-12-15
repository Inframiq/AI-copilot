/**
 * The landing page's type scale and buttons, in one place so every section
 * draws from the same few styles (palette in globals.css, `.kx-mk`).
 */

const DISPLAY = "font-[family-name:var(--font-geist)]";

/** The small line over a headline. In words as written: mono capitals over
 * every section read as AI-generated (the user, 2026-12-13). */
export const EYEBROW = "text-[14px] font-semibold tracking-[-0.005em] sm:text-[15px]";

/** Labels inside cards, demos and lists: same rule, smaller. */
export const LABEL = "text-[12px] font-medium sm:text-[13px]";

/** Section headlines. */
export const H2 = `${DISPLAY} text-[clamp(32px,4.6vw,60px)] font-semibold leading-[1.02] tracking-[-0.038em] 3xl:text-[68px]`;

/** Headlines inside a section. */
export const H3 = `${DISPLAY} text-[clamp(23px,2.4vw,32px)] font-semibold leading-[1.1] tracking-[-0.025em] 3xl:text-[36px]`;

/** Supporting paragraphs. */
export const LEAD = "text-[16px] leading-[1.6] 2xs:text-[17px] lg:text-[19px] 3xl:text-[20px]";

/** Every figure and date: the page's own font with digits of one width (a
 * lone step number in DISPLAY_FONT doesn't need it). Never MONO, and never
 * "01": both read as a template, not as a product (the user, 2026-12-13). */
export const FIGURE = "tabular-nums";

/** Only for text that really is plain text or code: what an ATS reads out of
 * a PDF, a <code>. Guarded by no-mono-type.test.ts. */
export const MONO = "font-[family-name:var(--font-geist-mono)]";

export const DISPLAY_FONT = DISPLAY;

/** Illustrative-example labels on demos. */
export const EXAMPLE_TAG = "text-[12px]";

const BASE =
  "relative inline-flex items-center justify-center gap-xs rounded-full text-[15px] font-semibold whitespace-nowrap " +
  "transition-[background-color,color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] " +
  "active:scale-[0.98] motion-reduce:transition-none";

/** The one action: a flat blue fill, no glow. */
export const CTA_PRIMARY = `${BASE} bg-[var(--blue)] text-white hover:bg-[#1f43e6]`;

/** The alternative: an outline in ink. */
export const CTA_SECONDARY = `${BASE} bg-transparent text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] hover:ring-[var(--ink)]`;

/** On ink sections: white fill. */
export const CTA_ON_DARK = `${BASE} bg-white text-[var(--ink)] hover:bg-[var(--blue-soft)]`;

export const CTA_SIZE_LG = "h-14 px-[28px]";
export const CTA_SIZE_SM = "h-10 px-[18px] text-[14px]";
