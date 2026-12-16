import Link from "next/link";
import type { JobDescription } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";
import { Tip } from "./Tip";

/** Enough to see a direction; more and the dots run together. */
const MOST = 24;
const STRONG = 70;

const month = new Intl.DateTimeFormat("en-GB", { month: "short" });

/** The latest scored jobs in the order they came, each one's ATS score as its height. The
 *  best one is named; each dot opens its job. */
export function ScoreChart({ jds }: { jds: JobDescription[] }) {
  const jobs = jds
    .filter((jd) => jd.ats_score != null)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .slice(-MOST);
  const n = jobs.length;
  // A lone job sits in the middle; otherwise they run from edge to edge.
  const x = (i: number) => (n === 1 ? 50 : 3 + (i / (n - 1)) * 94);
  // The best of every job, so it is the figure above; not named here if it is
  // older than the ones drawn.
  const top = Math.max(...jds.map((jd) => jd.ats_score ?? 0));
  const best = jobs.findIndex((jd) => jd.ats_score === top);
  const line = jobs.map((jd, i) => `${i ? "L" : "M"}${x(i)} ${100 - jd.ats_score!}`).join("");
  const months = jobs
    .map((jd, i) => ({ i, name: month.format(new Date(jd.created_at)) }))
    .filter((m, k, all) => k === 0 || m.name !== all[k - 1].name)
    // Two names too close would print over each other.
    .filter((m, k, all) => k === all.length - 1 || x(all[k + 1].i) - x(m.i) > 11);

  return (
    <div className="flex flex-1 flex-col pl-8 pt-2">
      <div className="relative h-48 border-b border-outline-variant sm:h-56">
        <span aria-hidden className="absolute -left-8 right-0 border-t border-dashed border-outline-variant" style={{ top: `${100 - STRONG}%` }}>
          <span className="absolute left-0 top-1 text-caption font-normal tabular text-on-surface-variant">{STRONG}%</span>
        </span>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id="score-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#1b8a4c" stopOpacity="0.28" />
              <stop offset="1" stopColor="#1b8a4c" stopOpacity="0" />
            </linearGradient>
          </defs>
          {n > 1 && (
            <>
              <path d={`${line}L${x(n - 1)} 100L${x(0)} 100Z`} fill="url(#score-fill)" />
              <path d={line} fill="none" stroke="#1b8a4c" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </>
          )}
        </svg>
        <ul>
          {jobs.map((jd, i) => (
            <li key={jd.id}>
              <Link
                href={`/jd/${jd.id}`}
                aria-label={`${jd.title}, ATS score ${jd.ats_score}%`}
                className="group absolute z-10 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full outline-none hover:z-20 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-primary"
                style={{ left: `${x(i)}%`, top: `${100 - jd.ats_score!}%` }}
              >
                <span
                  className={`rounded-full ring-2 ring-surface-container-lowest transition-transform duration-150 group-hover:scale-125 ${
                    i === best ? "h-4 w-4 bg-[#0d5a35]" : "h-2.5 w-2.5 bg-[#1b8a4c]"
                  }`}
                />
                {i === best && (
                  <span className="absolute bottom-full mb-0.5 text-label-md font-semibold tabular text-on-surface group-hover:invisible">
                    {jd.ats_score}%
                  </span>
                )}
                <Tip at={x(i)}>
                  <span className="text-label-md font-semibold">{jd.ats_score}%</span>
                  <span className="line-clamp-2">{jd.title}</span>
                  <span className="opacity-70">{formatDate(jd.created_at)}</span>
                </Tip>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden className="relative mt-sm h-4 text-caption font-normal text-on-surface-variant">
        {months.map((m) => (
          <span key={m.i} className={`absolute ${n === 1 ? "-translate-x-1/2" : ""}`} style={{ left: `${n === 1 ? 50 : x(m.i) - 3}%` }}>
            {m.name}
          </span>
        ))}
      </div>
    </div>
  );
}
