"use client";
import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import { Check } from "@phosphor-icons/react";
import { EXAMPLE_TAG, FIGURE, H2 } from "./cta";
import { Segmented } from "./Segmented";
import { useReduced } from "./useReduced";

/**
 * One résumé against three jobs, in one table: what each job scans for and
 * how much of it the résumé states in those words. The switch above shows
 * the same table after tailoring: work described in other words now counts,
 * and what the résumé gives no evidence for still does not. It switches
 * over once by itself when first seen, unless the visitor already has.
 */

const VIEWS = ["Your résumé", "Tailored"] as const;

interface Job {
  title: string;
  terms: { term: string; standing: "stated" | "reworded" | "missing" }[];
}

const JOBS: Job[] = [
  {
    title: "Backend Engineer",
    terms: [
      { term: "Python", standing: "stated" },
      { term: "PostgreSQL", standing: "stated" },
      { term: "REST APIs", standing: "reworded" },
      { term: "CI/CD pipelines", standing: "reworded" },
    ],
  },
  {
    title: "Platform Engineer",
    terms: [
      { term: "AWS", standing: "stated" },
      { term: "Docker", standing: "stated" },
      { term: "Release automation", standing: "reworded" },
      { term: "Monitoring", standing: "missing" },
    ],
  },
  {
    title: "Engineering Lead",
    terms: [
      { term: "Python", standing: "stated" },
      { term: "Roadmap planning", standing: "reworded" },
      { term: "Cross-team delivery", standing: "missing" },
      { term: "Mentoring", standing: "missing" },
    ],
  },
];

export function Problem() {
  const [view, setView] = useState<(typeof VIEWS)[number]>(VIEWS[0]);
  const tailored = view === "Tailored";
  const reduce = useReduced();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.7 });
  const touched = useRef(false);

  useEffect(() => {
    if (!seen || reduce) return;
    const t = setTimeout(() => !touched.current && setView("Tailored"), 1500);
    return () => clearTimeout(t);
  }, [seen, reduce]);

  return (
    <section className="border-y border-[var(--line)] bg-[var(--mist)]">
      <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section-sm)] lg:max-[1679px]:py-[112px]">
        <h2 className={`${H2} text-[var(--ink)]`}>
          Every job scans for different words. <span className="text-[#757575] lg:block">KripaX writes your experience in them.</span>
        </h2>
        <div className="mt-[24px] flex flex-wrap items-center justify-between gap-md sm:mt-[32px] lg:mt-[44px]">
          <p className="text-[15px] text-[var(--slate)] sm:text-[17px]">The same résumé, read for three roles.</p>
          <Segmented
            label="Show the résumé as"
            options={VIEWS}
            value={view}
            onChange={(v) => {
              touched.current = true;
              setView(v);
            }}
            className="w-full sm:w-[280px]"
          />
        </div>

        <div ref={ref} className="mt-md grid grid-cols-3 divide-x divide-[var(--line)] overflow-hidden rounded-[14px] bg-white ring-1 ring-[var(--line)]">
          {JOBS.map((job) => {
            const counted = job.terms.filter((t) => t.standing === "stated" || (tailored && t.standing === "reworded")).length;
            return (
              <article key={job.title} className="flex min-w-0 flex-col p-[10px] max-[359px]:px-[7px] sm:p-lg lg:p-xl">
                <h3 className="text-[14px] font-semibold leading-[1.25] tracking-[-0.01em] text-[var(--ink)] sm:text-[18px] lg:text-[20px]">{job.title}</h3>
                <ul className="mt-sm flex flex-col sm:mt-md">
                  {job.terms.map((t) => {
                    const on = t.standing === "stated" || (tailored && t.standing === "reworded");
                    const written = tailored && t.standing === "reworded";
                    return (
                      <li key={t.term} className="flex min-h-[46px] items-center gap-[6px] border-t border-[var(--line)] py-[8px] text-[12px] leading-[1.3] max-[359px]:gap-[4px] max-[359px]:text-[11px] sm:gap-sm sm:text-[15px]">
                        <span
                          aria-hidden
                          className={`flex h-[16px] w-[16px] shrink-0 items-center max-[359px]:h-[14px] max-[359px]:w-[14px] justify-center rounded-full transition-colors duration-300 sm:h-[18px] sm:w-[18px] ${
                            written ? "bg-[var(--blue)] text-white" : on ? "bg-[var(--ink)] text-white" : "border border-dashed border-[var(--slate-2)]"
                          }`}
                        >
                          {on && <Check size={10} weight="bold" />}
                        </span>
                        <span className={`min-w-0 transition-colors duration-300 ${written ? "font-semibold text-[var(--blue)]" : on ? "text-[var(--ink)]" : "text-[var(--slate)]"}`}>
                          {t.term}
                        </span>
                        <span className="sr-only">{written ? "now written in these words" : on ? "stated on the résumé" : "not stated in these words"}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-auto border-t border-[var(--line)] pt-sm text-[12px] leading-[1.4] text-[var(--slate)] sm:pt-md sm:text-[14px]">
                  <span className={`${FIGURE} block text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-[var(--ink)] sm:text-[32px]`}>
                    {counted} of {job.terms.length}
                  </span>
                  in the job&apos;s words
                </p>
              </article>
            );
          })}
        </div>
        <p className={`${EXAMPLE_TAG} mt-md text-[var(--slate)]`}>
          Illustrative example. Work the résumé describes in other words is reworded. Work it does not show stays out.
        </p>
      </div>
    </section>
  );
}
