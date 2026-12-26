import type { Bar } from "./parts";

const DAY = 86_400_000;
/** A moment's day in India (YYYY-MM-DD), the calendar Admin counts by. */
export const indiaDay = (at: string | number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10);
const short = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** The most bars that still read as days; a longer period is drawn by week. */
const MOST = 62;

/** A bar for every day from `from` to `to`, empty days included, or for every
 * week when there are too many days. The last one always ends on `to`. */
export function dayBars(values: Map<string, number>, from: string, to: string): Bar[] {
  const count = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  if (!(count > 0)) return [];
  const size = count > MOST ? 7 : 1;
  return Array.from({ length: Math.ceil(count / size) }, (_, i) => {
    const end = shift(to, -(Math.ceil(count / size) - 1 - i) * size);
    const days = Array.from({ length: size }, (_, d) => shift(end, d - size + 1));
    return {
      key: end,
      label: size === 1 ? short(end) : `${short(days[0])} - ${short(end)}`,
      value: days.reduce((sum, d) => sum + (values.get(d) ?? 0), 0),
    };
  });
}

export const daysBefore = (day: string, by: number) => shift(day, -by);
