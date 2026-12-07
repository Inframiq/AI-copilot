"use client";
import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { useReduced } from "./useReduced";
import { MicrophoneStage } from "@phosphor-icons/react";
import { EXAMPLE_TAG, MONO } from "./cta";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Job tracking: each saved job description carries a status. Once on
 * screen, one job moves from Applied to Interview, and the offer to
 * prepare interview questions appears, as it does in the app. Example jobs.
 */
const STATUSES = ["Not applied", "Applied", "Interview", "Offer", "Rejected"] as const;
type Status = (typeof STATUSES)[number];

const JOBS: { title: string; company: string; status: Status }[] = [
  { title: "Data Analyst", company: "Example Retail", status: "Applied" },
  { title: "Product Analyst", company: "Example Fintech", status: "Not applied" },
  { title: "Analytics Engineer", company: "Example Health", status: "Applied" },
];

export function TrackingDemo() {
  const reduce = useReduced();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    if (reduce) {
      setMoved(true);
      return;
    }
    if (!inView) return;
    const t = setTimeout(() => setMoved(true), 700);
    return () => clearTimeout(t);
  }, [inView, reduce]);

  return (
    <div ref={ref} className="rounded-[8px] bg-[var(--ink-2)] p-lg shadow-[0_0_0_1px_var(--ink-line)]">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-[#b9bec8]">Saved jobs</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>
      <ul className="mt-md divide-y divide-[var(--ink-line)]">
        {JOBS.map((job, i) => {
          const status: Status = i === 0 && moved ? "Interview" : job.status;
          return (
            <li key={job.title} className="flex items-center gap-md py-[12px]">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-white">{job.title}</p>
                <p className="truncate text-[13px] text-[var(--slate-2)]">{job.company}</p>
              </div>
              <motion.span
                key={status}
                initial={reduce || i !== 0 ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE }}
                className={`${MONO} shrink-0 rounded-full px-sm py-[3px] text-[12px] ${
                  status === "Interview" ? "bg-[var(--blue)] text-white" : "bg-[var(--ink-line)] text-[#b9bec8]"
                }`}
              >
                {status}
              </motion.span>
            </li>
          );
        })}
      </ul>
      <motion.div
        initial={false}
        animate={{ opacity: moved ? 1 : 0, height: moved ? "auto" : 0 }}
        transition={{ duration: 0.5, ease: EASE, delay: reduce ? 0 : 0.25 }}
        className="overflow-hidden"
        aria-hidden={!moved}
      >
        <p className="mt-sm flex items-center gap-sm rounded-[6px] bg-[var(--blue)]/15 px-md py-sm text-[13px] text-white">
          <MicrophoneStage size={16} className="shrink-0 text-[var(--blue-on-dark)]" aria-hidden />
          Data Analyst moved to Interview. Prepare for this interview?
        </p>
      </motion.div>
      <p className={`${MONO} mt-md text-[12px] text-[var(--slate-2)]`}>{STATUSES.join("  ·  ")}</p>
    </div>
  );
}
