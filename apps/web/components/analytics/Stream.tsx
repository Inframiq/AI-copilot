import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { FOCUS_RING } from "@/lib/focus";

export interface Stage {
  label: string;
  count: number;
}

const COL = 100;
const MID = 100;

/** One smooth band, as tall at each stage as the jobs that reached it. It
 *  closes to a point where nobody has been yet. */
function band(stages: Stage[], max: number, height: number, extra = 0) {
  const half = stages.map((s) => (s.count > 0 ? Math.max((s.count / max) * height, 5) / 2 + extra : 0));
  const edge = (side: 1 | -1) =>
    half.map((h, i) => ({ from: i === 0 ? 0 : i * COL + 24, to: (i + 1) * COL - (i === half.length - 1 ? 0 : 24), y: MID + side * h }));
  const top = edge(-1);
  const low = edge(1).reverse();
  let d = `M0 ${top[0].y}`;
  top.forEach((p, i) => {
    const next = top[i + 1];
    d += `H${p.to}`;
    if (next) d += `C${(p.to + next.from) / 2} ${p.y} ${(p.to + next.from) / 2} ${next.y} ${next.from} ${next.y}`;
  });
  d += `V${low[0].y}`;
  low.forEach((p, i) => {
    const next = low[i + 1];
    d += `H${p.from}`;
    if (next) d += `C${(p.from + next.to) / 2} ${p.y} ${(p.from + next.to) / 2} ${next.y} ${next.to} ${next.y}`;
  });
  return `${d}Z`;
}

/** The furthest anyone has got, as one line. */
function headline(stages: Stage[]) {
  const [jobs, , interviews, , offers] = stages.map((s) => s.count);
  const of = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  if (jobs === 0) return "No jobs analyzed yet";
  if (offers > 0) return `${of(offers, "offer")} from ${of(jobs, "job")}`;
  if (interviews > 0) return `${of(interviews, "interview")} from ${of(jobs, "job")}`;
  return `${of(jobs, "job")} analyzed`;
}

/**
 * The whole search in one picture: every job analyzed comes in on the left,
 * and the stream narrows to the ones that led somewhere.
 */
export function Stream({ stages }: { stages: Stage[] }) {
  const total = stages[0].count;
  const max = Math.max(...stages.map((s) => s.count), 1);
  // Before the first job: the stream's shape, faint, and no figures.
  const drawn = total > 0 ? stages : [10, 7, 4, 2, 1].map((count, i) => ({ ...stages[i], count }));
  const top = total > 0 ? max : 10;

  return (
    <section aria-labelledby="stream-title" className="an-stage relative overflow-hidden rounded-2xl text-white">
      <div className="flex items-start justify-between gap-md p-md pb-0 sm:p-xl sm:pb-0">
        <h2
          id="stream-title"
          className="min-w-0 font-display text-[26px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[34px] lg:text-[42px]"
        >
          {headline(stages)}
        </h2>
        <Link
          href="/jd"
          className={`inline-flex h-10 shrink-0 items-center gap-sm whitespace-nowrap rounded-xl bg-white px-md text-label-md font-semibold text-[#06291d] transition-colors hover:bg-[#d9f7e5] sm:h-11 ${FOCUS_RING}`}
        >
          {total > 0 ? (
            <>
              <span className="sm:hidden">Update</span>
              <span className="hidden sm:inline">Update statuses</span>
            </>
          ) : (
            "Analyze a job"
          )}
          <ArrowRight size={16} weight="bold" className="max-sm:hidden" />
        </Link>
      </div>

      <div aria-hidden className="relative mt-lg h-40 sm:mt-md sm:h-56 lg:h-64">
        <svg viewBox="0 0 500 200" preserveAspectRatio="none" className={`absolute inset-0 h-full w-full ${total > 0 ? "an-pour" : "opacity-20"}`}>
          <defs>
            <linearGradient id="stream-fill" x1="0" x2="1">
              <stop stopColor="#1fb566" />
              <stop offset="0.5" stopColor="#4fdc91" />
              <stop offset="1" stopColor="#c8ffdd" />
            </linearGradient>
          </defs>
          <path d={`M0 ${MID}H500`} stroke="#fff" strokeOpacity="0.3" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={band(drawn, top, 138, 28)} fill="url(#stream-fill)" opacity="0.14" />
          <path d={band(drawn, top, 138, 14)} fill="url(#stream-fill)" opacity="0.24" />
          <path d={band(drawn, top, 138)} fill="url(#stream-fill)" />
        </svg>
      </div>

      <ol className="grid grid-cols-5">
        {stages.map(({ label, count }, i) => (
          <li
            key={label}
            className={`flex min-w-0 flex-col px-2 pb-md pt-3 sm:px-lg sm:pb-lg ${i === 0 ? "2xs:max-sm:pl-md 2xs:max-sm:pr-0 sm:pl-xl" : ""} ${count === 0 ? "text-white/60" : ""}`}
          >
            {total > 0 && (
              <span className="font-display text-[26px] font-semibold leading-none tracking-[-0.03em] tabular sm:text-[36px]">{count}</span>
            )}
            <span className="mt-1.5 text-caption font-medium leading-tight sm:text-label-md">{label}</span>
            {count > 0 && i > 0 && (
              <span className="mt-0.5 text-caption font-normal tabular text-white/70 sm:text-label-sm">{Math.round((count / total) * 100)}%</span>
            )}
          </li>
        ))}
      </ol>
      <InfoTooltip
        className="absolute! bottom-3 right-3 [&_button]:text-white/70"
        text="Every job you've analyzed, and how far each one got. Strong match is a match score of 70% or higher (an estimate, not an employer's screening result). Interview, Final round and Offer follow the status you set on each job."
      />
    </section>
  );
}
