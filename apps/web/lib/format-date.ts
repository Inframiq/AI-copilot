/**
 * Dates as people read them: "7 Jan 2027". The month in words, so a date
 * never reads two ways (1/7/2027 is 1 July in India and 7 January in the
 * US). en-GB fixes the order for everyone, whatever the browser's locale.
 */
const FULL = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "7 Jan 2027". */
export function formatDate(value: string | number | Date): string {
  return FULL.format(new Date(value));
}

/** "7 Jan", for a date within the next few weeks. */
export function formatDayMonth(value: string | number | Date): string {
  return SHORT.format(new Date(value));
}
