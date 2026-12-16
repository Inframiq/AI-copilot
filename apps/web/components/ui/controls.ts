import { FOCUS_RING } from "@/lib/focus";

/**
 * The signed-in app's buttons and fields, in one place (the landing page has
 * its own in components/marketing/cta.ts). Class names rather than
 * components, because the same look is worn by a <button>, a <Link>, an <a>
 * and a <label>.
 *
 * One primary per view: it is the step the page is for. Everything else is
 * secondary (an outline) or quiet (text until hovered).
 */

const BUTTON =
  "inline-flex shrink-0 items-center justify-center gap-sm whitespace-nowrap rounded-lg font-semibold [&_svg]:shrink-0 " +
  "transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:active:scale-100 " +
  "disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 " +
  FOCUS_RING;

export const BTN_MD = "h-10 px-md text-label-md";
export const BTN_SM = "tap h-8 px-3 text-label-sm";

export const BTN_PRIMARY = `${BUTTON} bg-primary text-on-primary enabled:hover:bg-primary-container [a]:hover:bg-primary-container`;
export const BTN_SECONDARY = `${BUTTON} border border-outline-variant bg-surface-container-lowest text-on-surface enabled:hover:border-outline enabled:hover:bg-surface-container-low [a]:hover:border-outline [a]:hover:bg-surface-container-low`;
export const BTN_QUIET = `${BUTTON} text-on-surface-variant enabled:hover:bg-surface-container enabled:hover:text-on-surface [a]:hover:bg-surface-container [a]:hover:text-on-surface`;
export const BTN_DANGER = `${BUTTON} bg-error text-on-error enabled:hover:brightness-90`;

/** A square button holding only an icon; always give it an aria-label. */
export const BTN_ICON = `tap inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface ${FOCUS_RING}`;

/** Text inputs, text areas and selects (add `select-field` to a select). */
export const FIELD =
  "rounded-lg border border-outline-variant bg-surface-container-lowest text-body-sm text-on-surface " +
  "placeholder:text-outline transition-[border-color,box-shadow] duration-150 outline-none " +
  "hover:border-outline focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-surface-container disabled:text-on-surface-variant";

/** The white, hairline-edged surface a section of a page sits on. */
export const PANEL = "rounded-2xl border border-line bg-surface-container-lowest";

/** A card that is itself the link: it lifts a little and its edge turns
 *  cobalt, and settles back when pressed. */
export const CARD_LINK =
  "transition-[translate,border-color,box-shadow,background-color] duration-200 ease-out " +
  "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg active:translate-y-0 active:shadow-sm motion-reduce:hover:translate-y-0 " +
  FOCUS_RING;

/** A segmented switch: the track, and each choice in it. */
export const SEGMENTS = "flex gap-0.5 rounded-lg bg-surface-container p-0.5";
export const segment = (active: boolean) =>
  `flex h-8 min-w-0 flex-1 items-center justify-center gap-xs whitespace-nowrap rounded-md px-3 text-label-sm font-medium transition-colors ${FOCUS_RING} ${
    active ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"
  }`;

/** A list row that is one link or button, edge to edge in a flush Panel. */
export const ROW =
  "transition-colors hover:bg-surface-container-low active:bg-surface-container focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary";
