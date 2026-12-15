import { CARD } from "./AtsReportView";

/** A résumé's page as bars: [width %, height px, space above px]. */
const LINES: [number, number, number][] = [
  [58, 6, 0], [82, 3, 4],
  [34, 4, 9], [92, 3, 5], [86, 3, 4], [70, 3, 4],
  [40, 4, 9], [90, 3, 5], [94, 3, 4], [62, 3, 4],
];

function Lines({ className }: { className: string }) {
  return (
    <div className={`absolute inset-0 flex flex-col p-[11%] ${className}`}>
      {LINES.map(([width, height, above], i) => (
        <span key={i} className="block shrink-0 rounded-full bg-current" style={{ width: `${width}%`, height, marginTop: above }} />
      ))}
    </div>
  );
}

/** A résumé being read: a line of light goes down the page, and the text it
 * has passed is picked out. Where the score's ring will be, the same size. */
export function ReadingPage({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`flex shrink-0 items-center justify-center ${className}`}>
      <div className="relative aspect-[4/5] h-full overflow-hidden rounded-lg border border-outline-variant/50 bg-surface-container-lowest shadow-md shadow-on-surface/10">
        <Lines className="text-surface-container-highest" />
        <Lines className="ats-read text-primary" />
        <div className="ats-light absolute inset-0">
          <div className="absolute inset-x-0 bottom-0 h-8 border-b-2 border-primary bg-gradient-to-b from-transparent to-primary/15" />
        </div>
      </div>
    </div>
  );
}

/** The report before there is one: its own layout, all of it loading. */
export function ReportLoading({ name }: { name: string }) {
  return (
    <div aria-busy className="grid grid-cols-1 items-start gap-gutter lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div className={`${CARD} flex flex-col gap-md`}>
        <div>
          <p className="truncate text-label-md text-on-surface" title={name}>{name}</p>
          <div className="skeleton mt-xs h-3 w-12 rounded-full" />
        </div>
        <div className="flex items-center gap-md sm:gap-lg">
          <div className="h-28 w-28 shrink-0 rounded-full border-[9px] border-surface-container-high sm:h-32 sm:w-32" />
          <div className="flex min-w-0 flex-1 flex-col gap-sm">
            {[70, 45, 45, 45, 80].map((w, i) => (
              <div key={i}>
                <div className="skeleton h-3 rounded-full" style={{ width: `${w}%` }} />
                <div className="skeleton mt-1.5 h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="skeleton h-6 w-32 rounded-full" />
        <div className="skeleton h-4 w-4/5 rounded-full" />
        <div className="flex gap-sm">
          <div className="skeleton h-10 flex-[1.3] rounded-xl" />
          <div className="skeleton h-10 flex-1 rounded-xl" />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-gutter">
        {[2, 3].map((rows) => (
          <div key={rows} className={CARD}>
            <div className="skeleton h-5 w-28 rounded-full" />
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="mt-md flex gap-sm">
                <div className="skeleton h-5 w-5 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-xs">
                  <div className="skeleton h-3 w-32 rounded-full" />
                  <div className="skeleton h-4 rounded-full" style={{ width: `${92 - i * 14}%` }} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
