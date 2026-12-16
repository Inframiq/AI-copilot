import type { JobDescription } from "@career-copilot/types";
import { formatDayMonth } from "@/lib/format-date";
import { Tip } from "./Tip";

const WEEKS = 6;
const DAY = 24 * 60 * 60 * 1000;

/** The last six weeks, oldest first, each ending the same weekday as today. */
export function lastWeeks(jds: JobDescription[], now = Date.now()) {
  return Array.from({ length: WEEKS }, (_, i) => {
    const ago = WEEKS - 1 - i;
    return {
      ago,
      from: now - (ago * 7 + 6) * DAY,
      to: now - ago * 7 * DAY,
      // A clock a little behind the server's still counts as today.
      jobs: jds.filter((jd) => Math.max(0, Math.floor((now - new Date(jd.created_at).getTime()) / (7 * DAY))) === ago),
    };
  });
}

/** One block for every job analyzed, stacked by the week it came in. */
export function WeekChart({ weeks }: { weeks: ReturnType<typeof lastWeeks> }) {
  const max = Math.max(...weeks.map((w) => w.jobs.length), 1);
  // A block is never a slab, and a busy week's still show as blocks.
  const size = Math.min(48, 168 / max);
  const gap = size > 7 ? 3 : size > 3 ? 1 : 0;
  return (
    <ul className="grid flex-1 grid-cols-6 gap-sm pt-2 sm:gap-3">
      {weeks.map(({ ago, from, to, jobs }, i) => (
        <li key={ago} className="group flex min-w-0 flex-col outline-none">
          <div className="flex h-48 flex-col items-center justify-end border-b border-outline-variant sm:h-56">
            <span className="relative flex w-full flex-col items-center">
              <span className={`mb-1.5 text-label-md tabular ${jobs.length ? "font-semibold text-on-surface" : "font-normal text-on-surface-variant"}`}>
                {jobs.length}
              </span>
              <span aria-hidden className="flex w-full max-w-14 flex-col" style={{ gap }}>
                {jobs.map((jd) => (
                  <span
                    key={jd.id}
                    className={`block transition-colors duration-150 group-hover:bg-[#0d5a35] ${ago === 0 ? "bg-[#1b8a4c]" : "bg-[#7cc79b]"} ${size > 14 ? "rounded-md" : size > 7 ? "rounded-[3px]" : ""}`}
                    style={{ height: size - gap }}
                  />
                ))}
              </span>
              {jobs.length > 0 && (
                <Tip at={((i + 0.5) / WEEKS) * 100}>
                  <span className="font-semibold">
                    {formatDayMonth(from)} - {formatDayMonth(to)}
                  </span>
                  {jobs.slice(0, 3).map((jd) => (
                    <span key={jd.id} className="line-clamp-1">{jd.title}</span>
                  ))}
                  {jobs.length > 3 && <span className="opacity-70">and {jobs.length - 3} more</span>}
                </Tip>
              )}
            </span>
          </div>
          <span className="mt-sm h-4 whitespace-nowrap text-center text-caption font-normal text-on-surface-variant">
            {ago === 0 ? (
              <>
                <span className="lg:hidden">Now</span>
                <span className="max-lg:hidden">This week</span>
              </>
            ) : (
              formatDayMonth(from)
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
