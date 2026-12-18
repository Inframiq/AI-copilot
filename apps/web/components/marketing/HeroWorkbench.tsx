"use client";
import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { useReduced } from "./useReduced";
import { EXAMPLE_TAG, FIGURE } from "./cta";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The hero's product view, drawn after the app: the tailoring review on the
 * left (the estimate, and each point with its old wording, its new wording
 * and its own switch) and the résumé itself on the right, a whole page in
 * the style the app exports. They are one thing: a switch changes the line
 * on the page and moves the estimate. On first sight the two points switch
 * on in turn, then the visitor has it.
 *
 * Every line is an illustrative example, labelled as one.
 */

/** The résumé's own points, as first written. */
const ORIGINALS = [
  "Wrote SQL queries for weekly reports on delivery delays for the operations team",
  "Automated the monthly returns summary for the finance team",
] as const;
const UNCHANGED = "Trained new analysts on the reporting process";

interface Job {
  title: string;
  company: string;
  /** The match estimate with every point as first written. */
  before: number;
  /** The rewrite of each point (*stars* mark the job's words) and what it adds to the estimate. */
  points: { text: string; gain: number; impact: 2 | 3 }[];
  /** What the job also asks for and the résumé does not show. */
  held: string;
}

const JOBS: Job[] = [
  {
    title: "Data Analyst",
    company: "Example Foods",
    before: 61,
    points: [
      { text: "Produced weekly *stakeholder reports* on delivery delays for the operations team, built from *SQL* queries", gain: 5, impact: 3 },
      { text: "*Automated reporting* of monthly returns for the finance team", gain: 3, impact: 2 },
    ],
    held: "Dashboarding, Python",
  },
  {
    title: "Operations Analyst",
    company: "Example Logistics",
    before: 68,
    points: [
      { text: "Produced the operations team's weekly *operational reports* on delivery delays from *SQL* queries", gain: 6, impact: 3 },
      { text: "Delivered *process automation* for the finance team's monthly returns", gain: 3, impact: 3 },
    ],
    held: "Forecasting",
  },
  {
    title: "Analytics Engineer",
    company: "Example Health",
    before: 42,
    points: [
      { text: "Wrote the *SQL* behind weekly *business reports* on delivery delays for the operations team", gain: 3, impact: 3 },
      { text: "Automated the finance team's monthly returns *reporting workflow*", gain: 2, impact: 2 },
    ],
    held: "dbt, Data modelling",
  },
];

/** The text with the job's words in blue, or plain. */
function Marked({ text, plain = false }: { text: string; plain?: boolean }) {
  if (plain) return <>{text.replaceAll("*", "")}</>;
  return <>{text.split("*").map((part, i) => (i % 2 ? <span key={i} className="text-[var(--blue)]">{part}</span> : part))}</>;
}

const RING = 2 * Math.PI * 42;

export function HeroWorkbench() {
  const reduce = useReduced();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  const touched = useRef(false);
  const [index, setIndex] = useState(0);
  const [on, setOn] = useState<[boolean, boolean]>([false, false]);

  // The one unprompted move: the points switch on in turn, unless the visitor got there first.
  useEffect(() => {
    if (reduce) {
      if (!touched.current) setOn([true, true]);
      return;
    }
    if (!inView) return;
    // On load it lets the headline finish its own edit first; scrolled to later, it answers sooner.
    const first = Math.max(800, 2600 - performance.now());
    const timers = [
      setTimeout(() => !touched.current && setOn([true, false]), first),
      setTimeout(() => !touched.current && setOn([true, true]), first + 1100),
    ];
    return () => timers.forEach(clearTimeout);
  }, [inView, reduce]);

  const job = JOBS[index];
  const score = job.before + job.points.reduce((sum, p, i) => sum + (on[i] ? p.gain : 0), 0);

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Illustrative example: one résumé tailored to three jobs"
      className="overflow-hidden rounded-[16px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.1),0_24px_48px_-32px_rgba(0,0,0,0.22)]"
    >
      {/* Which job */}
      <div className="flex items-stretch justify-between border-b border-[var(--line)] pr-md lg:pr-lg">
        <div role="group" aria-label="Choose a job" className="grid min-w-0 flex-1 grid-cols-3 sm:flex sm:flex-none">
          {JOBS.map((j, i) => (
            <button
              key={j.title}
              type="button"
              aria-pressed={i === index}
              onClick={() => {
                touched.current = true;
                setIndex(i);
                setOn([true, true]);
              }}
              className={`relative min-h-[56px] px-[12px] text-left text-[13px] font-semibold leading-[1.25] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--blue)] sm:px-lg sm:text-[15px] ${
                i === index ? "text-[var(--ink)]" : "text-[#6b6b6b] hover:text-[var(--ink)]"
              }`}
            >
              {j.title}
              {i === index && (
                <motion.span
                  aria-hidden
                  layoutId="hero-job"
                  transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 42 }}
                  className="absolute inset-x-[12px] -bottom-px h-[2px] bg-[var(--blue)] sm:inset-x-lg"
                />
              )}
            </button>
          ))}
        </div>
        <span className={`${EXAMPLE_TAG} self-center text-[var(--slate)] max-sm:hidden`}>Example</span>
      </div>

      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,44%)] lg:grid-cols-[minmax(0,1fr)_minmax(0,490px)] 3xl:grid-cols-[minmax(0,1fr)_minmax(0,600px)]">
        {/* The review */}
        <div className="flex flex-col p-md sm:p-lg lg:p-xl 3xl:p-[44px]">
          <div className="flex items-center gap-md sm:gap-lg">
            <div className="relative h-[76px] w-[76px] shrink-0 sm:h-[96px] sm:w-[96px] md:max-lg:h-[76px] md:max-lg:w-[76px]">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="50" cy="50" r="42" fill="none" strokeWidth="8" className="stroke-[#ececec]" />
                <motion.circle
                  cx="50" cy="50" r="42" fill="none" strokeWidth="8" className="stroke-[var(--blue)]"
                  strokeDasharray={RING}
                  initial={false}
                  animate={{ strokeDashoffset: RING * (1 - score / 100) }}
                  transition={{ duration: reduce ? 0 : 0.8, ease: EASE }}
                />
              </svg>
              <motion.span
                key={score}
                initial={reduce ? false : { opacity: 0.25 }}
                animate={{ opacity: 1 }}
                className={`${FIGURE} absolute inset-0 flex items-center justify-center text-[26px] font-semibold tracking-[-0.04em] text-[var(--ink)] sm:text-[34px] md:max-lg:text-[26px]`}
              >
                {score}
              </motion.span>
            </div>
            <div>
              <p className="text-[17px] font-semibold leading-[1.25] tracking-[-0.015em] text-[var(--ink)] sm:text-[21px] md:max-lg:text-[18px]">Job match estimate</p>
              <p className={`${FIGURE} mt-[4px] text-[14px] leading-[1.45] text-[var(--slate)] sm:text-[15px]`}>
                {job.before} before.{" "}
                <span className={`font-semibold text-[var(--blue)] transition-opacity duration-300 ${score > job.before ? "" : "opacity-0"}`}>+{score - job.before} with your choices.</span>
              </p>
            </div>
          </div>

          <ul className="mt-md flex flex-col gap-[10px] sm:mt-lg">
            {job.points.map((p, i) => (
              // Phones show the first point only: one edit says it.
              <li key={i} className={`rounded-[12px] p-md ring-1 ring-inset transition-shadow duration-300 sm:p-[18px] md:max-lg:p-[14px] ${i > 0 ? "max-sm:hidden" : ""} ${on[i] ? "ring-[var(--blue)]" : "ring-[var(--line)]"}`}>
                <div className="flex items-start justify-between gap-md">
                  <p className="text-[13px] leading-[1.45] sm:text-[14px]">
                    <span data-on={on[i]} className={`kx-strike transition-colors duration-500 ${on[i] ? "text-[#757575]" : "text-[var(--ink)]"}`}>{ORIGINALS[i]}</span>
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on[i]}
                    aria-label={`Use the rewrite of point ${i + 1}`}
                    onClick={() => {
                      touched.current = true;
                      setOn((v) => (i === 0 ? [!v[0], v[1]] : [v[0], !v[1]]));
                    }}
                    className="-m-[9px] shrink-0 rounded-full p-[9px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                  >
                    <span className={`relative block h-[26px] w-[46px] rounded-full transition-colors duration-300 ${on[i] ? "bg-[var(--blue)]" : "bg-[var(--slate-2)]"}`}>
                      <motion.span
                        aria-hidden
                        className="absolute left-0 top-[3px] h-[20px] w-[20px] rounded-full bg-white"
                        initial={false}
                        animate={{ x: on[i] ? 23 : 3 }}
                        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 36 }}
                      />
                    </span>
                  </button>
                </div>
                <p
                  className={`mt-[8px] text-pretty text-[15px] font-medium leading-[1.45] transition-opacity duration-500 sm:text-[17px] md:max-lg:text-[15px] ${
                    i === 0 ? "min-h-[4.35em] sm:min-h-[2.9em] md:min-h-[4.35em] xl:min-h-[2.9em]" : "min-h-[2.9em] xl:min-h-[1.45em]"
                  } ${on[i] ? "text-[var(--ink)]" : "opacity-40"}`}
                >
                  <Marked text={p.text} />
                </p>
                <p className="mt-[8px] flex items-center gap-[7px] text-[13px] text-[var(--slate)]">
                  <span aria-hidden className="flex gap-[3px]">
                    {[0, 1, 2].map((d) => (
                      <span key={d} className={`h-[6px] w-[6px] rounded-full ${d < p.impact ? "bg-[var(--blue)]" : "bg-[#d9d9d9]"}`} />
                    ))}
                  </span>
                  {p.impact === 3 ? "High impact" : "Medium impact"}
                </p>
              </li>
            ))}
            <li className="flex items-center justify-between gap-md rounded-[12px] px-[18px] py-[15px] ring-1 ring-inset ring-[var(--line)] max-md:hidden md:max-lg:px-[14px] md:max-lg:py-[12px]">
              <span className="text-[14px] leading-[1.45] text-[var(--ink)]">{UNCHANGED}</span>
              <span className="shrink-0 text-[13px] text-[var(--slate)]">Not changed</span>
            </li>
          </ul>

          <p className="mt-md text-[13px] leading-[1.5] text-[var(--slate)] max-sm:hidden sm:text-[14px] md:mt-auto md:pt-md">
            <span className="font-semibold text-[var(--ink)]">Left out:</span> {job.held}. The job asks, but the résumé does not show it.
          </p>
        </div>

        {/* The résumé, a whole page as the app exports it */}
        <div className="border-[var(--line)] relative bg-[#f3f4f6] px-md pt-md max-sm:hidden max-md:border-t
 sm:px-xl sm:pt-xl md:border-l md:px-[20px] md:py-[24px] lg:px-[36px] lg:py-[36px] 3xl:px-[48px] 3xl:py-[44px]">
          <div className="mx-auto h-[320px] max-w-[560px] overflow-hidden bg-white px-[7%] pt-[7.5%] font-[Arial,Helvetica,sans-serif] text-[11px] leading-[1.45] text-[#1c1c1c] shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_12px_28px_-14px_rgba(0,0,0,0.25)] sm:h-[460px] sm:text-[12px] md:h-full md:min-h-[460px] md:max-w-none md:text-[10.5px] lg:min-h-[520px] lg:text-[11.5px] 3xl:text-[13.5px]">
            <p className="text-[19px] font-bold leading-[1.2] text-black sm:text-[21px] md:max-lg:text-[18px] 3xl:text-[25px]">Priya Sharma</p>
            <p className="mt-[2px] text-[#444]">priya@example.com | Hyderabad, India</p>

            <PageHeading>SUMMARY</PageHeading>
            <p>Data analyst with three years of reporting for retail operations.</p>

            <PageHeading>EXPERIENCE</PageHeading>
            <PageJob title="Data Analyst" company="Example Retail" dates="2023 - Present" />
            <ul className="mt-[3px] flex flex-col gap-[3px]">
              {job.points.map((p, i) => (
                <li key={i} className="flex gap-[8px]">
                  <span aria-hidden>•</span>
                  <span>
                    <span
                      key={on[i] ? p.text : "original"}
                      className={on[i] ? "kx-landed bg-[var(--blue-soft)] py-[1px] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]" : ""}
                    >
                      <Marked plain text={on[i] ? p.text : ORIGINALS[i]} />
                    </span>
                  </span>
                </li>
              ))}
              <PagePoint>{UNCHANGED}</PagePoint>
            </ul>
            <PageJob title="Operations Associate" company="Example Couriers" dates="2021 - 2022" className="mt-[9px]" />
            <ul className="mt-[3px] flex flex-col gap-[3px]">
              <PagePoint>Tracked dispatches in Excel and reported late orders each day</PagePoint>
              <PagePoint>Answered courier and customer queries on delayed parcels</PagePoint>
            </ul>

            <PageHeading>EDUCATION</PageHeading>
            <PageJob title="Bachelor of Commerce" company="Example University" dates="2021" />

            <PageHeading>SKILLS</PageHeading>
            <p>SQL, Excel, Google Sheets, Reporting, Data cleaning</p>
          </div>
          {/* Phones show the top of the page: it fades out rather than stopping mid-line. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[72px] bg-gradient-to-t from-[#f3f4f6] to-transparent md:hidden" />
        </div>
      </div>
    </div>
  );
}

function PageHeading({ children }: { children: string }) {
  return <p className="mb-[5px] mt-[13px] border-b-[1.5px] border-black pb-[2px] text-[1.1em] font-bold tracking-[0.06em] text-black">{children}</p>;
}

function PageJob({ title, company, dates, className = "" }: { title: string; company: string; dates: string; className?: string }) {
  return (
    <p className={className}>
      <span className="font-bold text-black">{title}</span>, {company} <span className="whitespace-nowrap text-[#5c5c5c]">| {dates}</span>
    </p>
  );
}

function PagePoint({ children }: { children: string }) {
  return (
    <li className="flex gap-[8px]">
      <span aria-hidden>•</span>
      <span>{children}</span>
    </li>
  );
}
