"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useReduced } from "./useReduced";
import { ArrowCounterClockwise, ArrowRight, Check, MinusCircle } from "@phosphor-icons/react";
import { EXAMPLE_TAG, EYEBROW, FIGURE, H2, LABEL } from "./cta";
import { useWide } from "./useWide";
import { REVIEW_STEPS as STEPS } from "./review-steps";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The review, step by step, on one example point: what you wrote, what the
 * job asks for, the suggested rewrite and the choice that stays yours. On a
 * laptop the section holds still while the page scrolls through the four
 * steps; on a phone, or with reduced motion, the steps are tapped through.
 * The panel is a recreation of the review's parts (impact dots, the job
 * items a point covers, the switch, Keep original), with example content.
 */

const ORIGINAL = "Wrote SQL queries for weekly reports on delivery delays for the operations team";

const REQUIREMENTS: { term: string; weight: "High" | "Medium" | "Low"; status: "stated" | "reworded" | "missing" }[] = [
  { term: "SQL", weight: "High", status: "stated" },
  { term: "Stakeholder reporting", weight: "High", status: "reworded" },
  { term: "Dashboarding", weight: "Medium", status: "missing" },
  { term: "Python", weight: "Low", status: "missing" },
];

const STATUS_LABEL = {
  stated: "On your résumé",
  reworded: "In your experience, other words",
  missing: "Not on your résumé",
} as const;

export function Transformation() {
  const reduce = useReduced();
  // Pinned only where the whole section fits under the top bar.
  const wide = useWide(1024, 600);
  return (
    <section id="transformation" className="scroll-mt-[68px] bg-[var(--ink)] text-white">
      {wide && !reduce ? <Pinned /> : <Stepped />}
    </section>
  );
}

function Intro() {
  return (
    <div className="max-w-[40rem]">
      <p className={`${EYEBROW} text-[var(--blue-on-dark)]`}>The review</p>
      <h2 className={`${H2} mt-md lg:text-[clamp(34px,3.6vw,52px)] 3xl:text-[56px] lg:short:text-[40px]`}>From job description to a résumé that speaks its language.</h2>
      <Link href="/how-it-works" className="group mt-lg inline-flex min-h-[32px] lg:short:mt-sm items-center gap-xs text-[15px] font-semibold text-white underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-on-dark)]">
        See every step
        <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-1" aria-hidden />
      </Link>
    </div>
  );
}

/** Laptop: the section pins and the four steps follow the scroll. */
function Pinned() {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setStep(Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length * 0.999 + 0.0001))));
  });

  return (
    <div ref={ref} style={{ height: `${STEPS.length * 75 + 60}vh` }} className="relative">
      <div className="sticky top-0 flex h-screen items-center pt-[68px]">
        <div className="mx-auto grid w-full max-w-[var(--page)] grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-[72px] px-gutter">
          <div>
            <Intro />
            <ol className="mt-xl flex flex-col short:mt-lg">
              {STEPS.map((s, i) => (
                <li key={s.title} className="relative border-l border-[var(--ink-line)] py-[14px] pl-lg short:py-[10px]">
                  <motion.span
                    aria-hidden
                    className="absolute -left-px top-0 h-full w-[2px] origin-top bg-[var(--blue)]"
                    initial={false}
                    animate={{ scaleY: i <= step ? 1 : 0 }}
                    transition={{ duration: 0.5, ease: EASE }}
                  />
                  <p
                    className={`text-[18px] font-semibold tracking-[-0.01em] transition-colors duration-300 ${
                      i === step ? "text-white" : "text-[var(--slate-2)]"
                    }`}
                  >
                    <span className={`${FIGURE} mr-sm text-[var(--blue-on-dark)]`}>{i + 1}</span>
                    {s.title}
                  </p>
                  <div className="kx-collapse" data-open={i === step}>
                    <p className="text-[15px] leading-[1.55] text-[#b5b5b5]">
                      <span className="block pt-[6px]">{s.text}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <ReviewPanel step={step} />
        </div>
      </div>
    </div>
  );
}

/** Phone, tablet, reduced motion: the same four steps, tapped through. */
function Stepped() {
  const [step, setStep] = useState(0);
  return (
    <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)] md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-center md:gap-[var(--columns)]">
      <div>
      <Intro />
      <div role="group" aria-label="Review steps" className="mt-xl grid grid-cols-4 gap-xs">
        {STEPS.map((s, i) => (
          <button
            key={s.title}
            type="button"
            aria-pressed={i === step}
            aria-label={`Step ${i + 1}: ${s.title}`}
            onClick={() => setStep(i)}
            className="group flex flex-col gap-[8px] py-xs text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-on-dark)]"
          >
            <span className={`h-[2px] w-full rounded-full transition-colors ${i <= step ? "bg-[var(--blue)]" : "bg-[var(--ink-line)]"}`} />
            <span className={`${FIGURE} text-[14px] font-semibold ${i === step ? "text-white" : "text-[var(--slate-2)]"}`}>{i + 1}</span>
          </button>
        ))}
      </div>
      <p className="mt-md text-[20px] font-semibold tracking-[-0.01em]">{STEPS[step].title}</p>
      <p className="mt-[6px] text-[15px] leading-[1.55] text-[#b5b5b5]">{STEPS[step].text}</p>
      <NextStep hidden={step === STEPS.length - 1} onNext={() => setStep((s) => s + 1)} className="max-md:hidden" />
      </div>
      <div className="mt-lg md:mt-0">
        <ReviewPanel step={step} />
      </div>
      <NextStep hidden={step === STEPS.length - 1} onNext={() => setStep((s) => s + 1)} className="md:hidden" />
    </div>
  );
}

/** Under the words on a tablet, under the panel on a phone. */
function NextStep({ hidden, onNext, className }: { hidden: boolean; onNext: () => void; className: string }) {
  if (hidden) return null;
  return (
    <button
      type="button"
      onClick={onNext}
      className={`mt-lg h-12 w-full rounded-full text-[15px] font-semibold text-white ring-1 ring-inset ring-[var(--ink-line)] hover:ring-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-on-dark)] ${className}`}
    >
      Next step
    </button>
  );
}

/** One layer of the panel: present from its step on, faint before it. */
function Layer({ show, children }: { show: boolean; children: React.ReactNode }) {
  const reduce = useReduced();
  return (
    <motion.div
      initial={false}
      animate={{ opacity: show ? 1 : 0.12, y: show || reduce ? 0 : 10, filter: show || reduce ? "blur(0px)" : "blur(2px)" }}
      transition={{ duration: 0.55, ease: EASE }}
      aria-hidden={!show}
    >
      {children}
    </motion.div>
  );
}

function ReviewPanel({ step }: { step: number }) {
  const [useRewrite, setUseRewrite] = useState(true);
  const decided = step >= 3;
  const applied = decided ? useRewrite : true;
  const score = step >= 2 && applied ? 66 : 61;

  return (
    <div className="overflow-hidden rounded-[8px] bg-[var(--ink-2)] shadow-[0_0_0_1px_var(--ink-line),0_40px_80px_-40px_rgba(0,0,0,0.8)]">
      <div className="flex items-center justify-between border-b border-[var(--ink-line)] px-lg py-sm">
        <span className="text-[13px] font-medium text-[#b5b5b5]">Review · Data Analyst</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>

      <div className="flex flex-col gap-lg p-lg lg:short:gap-md lg:short:p-md">
        {/* 1. The original point */}
        <Layer show>
          <p className={`${LABEL} text-[var(--slate-2)]`}>Your point</p>
          <p className={`mt-[6px] text-[15px] leading-[1.55] ${step >= 2 && applied ? "text-[var(--slate-2)] line-through decoration-[var(--ink-line)]" : "text-white"}`}>
            {ORIGINAL}
          </p>
        </Layer>

        {/* 2. What the job asks for */}
        <Layer show={step >= 1}>
          <p className={`${LABEL} text-[var(--slate-2)]`}>The job asks for</p>
          <ul className="@container mt-[8px] divide-y divide-[var(--ink-line)]">
            {REQUIREMENTS.map((r) => (
              <li key={r.term} className="flex items-center gap-sm py-[8px] text-[14px] lg:short:py-[6px]">
                {r.status === "missing" ? (
                  <MinusCircle size={16} className="shrink-0 text-[var(--slate-2)]" aria-hidden />
                ) : (
                  <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--blue)]">
                    <Check size={9} weight="bold" />
                  </span>
                )}
                <span className="min-w-0 flex-1 text-white">{r.term}</span>
                <span className="hidden text-[12px] text-[var(--slate-2)] @min-[420px]:inline">{STATUS_LABEL[r.status]}</span>
                <span className={"w-[60px] shrink-0 text-right text-[12px] font-medium text-[var(--blue-on-dark)]"}>
                  {r.weight}
                </span>
              </li>
            ))}
          </ul>
        </Layer>

        {/* 3. The rewrite */}
        <Layer show={step >= 2}>
          <div className="rounded-[6px] border border-[var(--ink-line)] p-md">
            <div className="flex flex-wrap items-center gap-xs">
              <span className={`${LABEL} text-[var(--slate-2)]`}>Suggested</span>
              <span className="ml-auto flex items-center gap-[6px] rounded-full bg-[var(--blue)]/15 px-sm py-[2px] text-[12px] font-medium text-[var(--blue-on-dark)]">
                <span aria-hidden className="flex gap-[2px]">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-[5px] w-[5px] rounded-full bg-[var(--blue-on-dark)]" />
                  ))}
                </span>
                High impact
              </span>
            </div>
            <p className={`mt-[8px] text-[15px] leading-[1.55] transition-colors ${applied ? "text-white" : "text-[var(--slate-2)]"}`}>
              Produced weekly <mark className="rounded-[3px] bg-[var(--blue)]/20 px-[3px] text-[var(--blue-on-dark)]">stakeholder reports</mark>{" "}
              on delivery delays for the operations team, built from{" "}
              <mark className="rounded-[3px] bg-[var(--blue)]/20 px-[3px] text-[var(--blue-on-dark)]">SQL</mark> queries
            </p>
            <p className="mt-[8px] text-[12px] text-[var(--slate-2)]">
              Covers: Stakeholder reporting, SQL. Dashboarding and Python are not claimed.
            </p>
          </div>
        </Layer>

        {/* 4. The choice */}
        <Layer show={decided}>
          <div className="flex flex-wrap items-center gap-md">
            <button
              type="button"
              role="switch"
              aria-checked={useRewrite}
              disabled={!decided}
              onClick={() => setUseRewrite((v) => !v)}
              className="flex items-center gap-sm rounded-full text-[14px] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue-on-dark)]"
            >
              <span className={`relative block h-[24px] w-[44px] shrink-0 rounded-full transition-colors duration-300 ${useRewrite ? "bg-[var(--blue)]" : "bg-[var(--ink-line)]"}`}>
                <motion.span
                  aria-hidden
                  className="absolute left-0 top-[2px] h-[20px] w-[20px] rounded-full bg-white"
                  initial={false}
                  animate={{ x: useRewrite ? 22 : 2 }}
                  transition={{ type: "spring", stiffness: 500, damping: 36 }}
                />
              </span>
              Use this rewrite
            </button>
            <button
              type="button"
              disabled={!decided || !useRewrite}
              onClick={() => setUseRewrite(false)}
              className="flex items-center gap-[6px] text-[14px] text-[#b5b5b5] transition-colors hover:text-white disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-on-dark)]"
            >
              <ArrowCounterClockwise size={14} aria-hidden />
              Keep original
            </button>
            <span className="ml-auto text-[13px] text-[#b5b5b5]">
              Job match estimate{" "}
              <motion.span key={score} initial={{ opacity: 0.3 }} animate={{ opacity: 1 }} className={`${FIGURE} text-[16px] font-semibold text-white`}>
                {score}
              </motion.span>
            </span>
          </div>
        </Layer>
      </div>
    </div>
  );
}
