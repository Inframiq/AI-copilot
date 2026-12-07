"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReduced } from "./useReduced";
import { Check } from "@phosphor-icons/react";
import { EXAMPLE_TAG, H2, LEAD, MONO } from "./cta";
import { useWide } from "./useWide";

/**
 * One résumé against three jobs. The postings start stacked behind each
 * other and spread apart as the section scrolls in, each showing what its
 * reader scans for and how much of that the same, unchanged résumé states
 * in those words. The point: the experience is often there, in other words.
 */

interface Job {
  title: string;
  terms: { term: string; stated: boolean }[];
}

const JOBS: Job[] = [
  {
    title: "Backend Engineer",
    terms: [
      { term: "Python", stated: true },
      { term: "REST APIs", stated: false },
      { term: "CI/CD pipelines", stated: false },
      { term: "PostgreSQL", stated: true },
    ],
  },
  {
    title: "Platform Engineer",
    terms: [
      { term: "AWS", stated: true },
      { term: "Docker", stated: true },
      { term: "release automation", stated: false },
      { term: "monitoring", stated: false },
    ],
  },
  {
    title: "Engineering Lead",
    terms: [
      { term: "roadmap prioritisation", stated: false },
      { term: "cross-team delivery", stated: false },
      { term: "mentoring", stated: false },
      { term: "Python", stated: true },
    ],
  },
];

export function Problem() {
  const reduce = useReduced();
  const wide = useWide(768);
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 95%", "start 55%"] });
  const animate = wide && !reduce;

  return (
    <section className="bg-[var(--mist)]">
      <div className="mx-auto max-w-[1240px] px-gutter py-[96px] sm:py-[128px]">
        <div className="grid gap-lg lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
          <h2 className={`${H2} text-[var(--ink)]`}>
            One résumé. Every job.
            <br />
            <span className="text-[var(--slate-2)]">That&apos;s the problem.</span>
          </h2>
          <p className={`${LEAD} max-w-[28rem] text-[var(--slate)]`}>
            Each role looks for different things. Send the same page to all of them and the experience they
            want is often there, just not in words their reader is scanning for.
          </p>
        </div>

        {/* Phone: a swipeable row, side by side like the laptop, not a stack. */}
        <div
          ref={ref}
          className="scrollbar-none relative -mx-gutter mt-[48px] flex snap-x snap-mandatory gap-sm overflow-x-auto px-gutter pb-md md:mx-0 md:mt-[64px] md:grid md:grid-cols-3 md:gap-lg md:overflow-visible md:px-0 md:pb-0"
        >
          {JOBS.map((job, i) => (
            <JobCard key={job.title} job={job} index={i} progress={scrollYProgress} animate={animate} />
          ))}
        </div>
        <p className={`${EXAMPLE_TAG} mt-lg text-[var(--slate-2)]`}>
          Illustrative example. The same résumé, read for three different roles.
        </p>
      </div>
    </section>
  );
}

function JobCard({
  job,
  index,
  progress,
  animate,
}: {
  job: Job;
  index: number;
  progress: MotionValue<number>;
  animate: boolean;
}) {
  // Side cards start tucked behind the middle one and slide out to their columns.
  const offset = (1 - index) * 104;
  const x = useTransform(progress, [0, 1], [`${offset}%`, "0%"]);
  const rotate = useTransform(progress, [0, 1], [(index - 1) * -4, 0]);
  const stated = job.terms.filter((t) => t.stated).length;

  return (
    <motion.article
      style={animate ? { x, rotate, zIndex: index === 1 ? 2 : 1 } : undefined}
      className="w-[72%] shrink-0 snap-start scroll-ml-gutter rounded-[6px] bg-white p-md shadow-[0_0_0_1px_rgba(10,12,16,0.06),0_24px_48px_-32px_rgba(10,12,16,0.3)] md:w-auto md:p-lg"
    >
      <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Job description</p>
      <h3 className="mt-[6px] text-[16px] font-semibold md:text-[18px] tracking-[-0.01em] text-[var(--ink)]">{job.title}</h3>
      <p className="mt-md text-[13px] text-[var(--slate)]">Scans for</p>
      <ul className="mt-xs flex flex-col gap-[8px]">
        {job.terms.map((t) => (
          <li key={t.term} className="flex items-center gap-sm text-[13px] md:text-[14px]">
            <span
              aria-hidden
              className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
                t.stated ? "bg-[var(--ink)] text-white" : "border border-dashed border-[var(--slate-2)]"
              }`}
            >
              {t.stated && <Check size={10} weight="bold" />}
            </span>
            <span className={t.stated ? "text-[var(--ink)]" : "text-[var(--slate)]"}>{t.term}</span>
            <span className="sr-only">{t.stated ? "stated on the résumé" : "not stated in these words"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-lg border-t border-[var(--line)] pt-md">
        <p className="text-[13px] text-[var(--slate)]">
          The same résumé states{" "}
          <span className={`${MONO} font-medium text-[var(--ink)]`}>
            {stated} of {job.terms.length}
          </span>{" "}
          in these words.
        </p>
      </div>
    </motion.article>
  );
}
