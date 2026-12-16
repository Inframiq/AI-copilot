import { PANEL } from "@/components/ui/controls";
import { CARD, COLUMNS } from "./AtsReportView";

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
      <div className="relative aspect-[4/5] h-full overflow-hidden rounded-lg border border-outline-variant bg-surface-container-lowest shadow-md shadow-on-surface/10">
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
    <div aria-busy className="flex min-w-0 flex-col gap-section">
      <div className={COLUMNS}>
        <div className="ats-stage flex min-h-[300px] min-w-0 flex-col gap-lg rounded-2xl p-md text-white sm:p-xl">
          <p className="truncate text-label-md font-semibold" title={name}>{name}</p>
          <div className="my-auto flex items-center gap-md sm:gap-xl">
            <span className="shrink-0 rounded-full bg-white p-2.5 sm:p-3">
              <span className="block h-24 w-24 rounded-full border-[8px] border-surface-container-high sm:h-36 sm:w-36 sm:border-[12px]" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-sm">
              <div className="h-9 w-32 rounded-full bg-white/20" />
              <div className="h-4 w-4/5 rounded-full bg-white/15" />
            </div>
          </div>
        </div>
        <div className={`${PANEL} flex flex-col gap-md p-md sm:p-xl`}>
          {[70, 45, 45, 45, 80].map((w, i) => (
            <div key={i}>
              <div className="skeleton h-4 rounded-full" style={{ width: `${w}%` }} />
              <div className="skeleton mt-1.5 h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
      <div className={`${COLUMNS} items-start`}>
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
