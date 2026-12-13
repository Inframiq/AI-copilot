"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { useReduced } from "./useReduced";
import { Check, MinusCircle } from "@phosphor-icons/react";
import { EXAMPLE_TAG, FIGURE, MONO } from "./cta";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The hero's moving piece: a résumé meeting a job description. The job's
 * terms light up one at a time and the matching bullet is re-set in the
 * job's wording. The last term is one the résumé gives no evidence for, so
 * it is held back rather than written in. Then the sequence rests and
 * starts again; it runs only while on screen, and visitors who ask for
 * reduced motion see the finished state.
 *
 * Every line here is an illustrative example, labelled as one.
 */

interface Bullet {
  term: string;
  before: string;
  after: [string, string, string];
}

const BULLETS: Bullet[] = [
  {
    term: "CI/CD pipelines",
    before: "Set up automated deployments that cut release time from 2 hours to 15 minutes",
    after: ["Built ", "CI/CD pipelines", " that cut release time from 2 hours to 15 minutes"],
  },
  {
    term: "REST APIs",
    before: "Wrote backend services and APIs used by the mobile app and partner integrations",
    after: ["Wrote backend services and ", "REST APIs", " used by the mobile app and partner integrations"],
  },
  {
    term: "roadmap prioritisation",
    before: "Worked with product to plan quarterly engineering priorities",
    after: ["Partnered with product on ", "roadmap prioritisation", " for quarterly engineering plans"],
  },
];

/** A job term with no evidence on the résumé. */
const HELD = "Kubernetes";

/** Match estimate after each step: start, three rewrites. */
const SCORES = [58, 63, 68, 72];

/** Steps: 0 original, 1-3 one rewrite each, 4 the held-back term shown. */
const LAST = BULLETS.length + 1;
const STEP_MS = 1500;
const REST_MS = 3800;

export function HeroDocument() {
  const reduce = useReduced();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduce) {
      setStep(LAST);
      return;
    }
    if (!inView) return;
    const t = setTimeout(
      () => setStep((s) => (s >= LAST ? 0 : s + 1)),
      step === 0 ? 900 : step >= LAST ? REST_MS : STEP_MS,
    );
    return () => clearTimeout(t);
  }, [step, inView, reduce]);

  const score = SCORES[Math.min(step, BULLETS.length)];
  const active = step >= 1 && step <= BULLETS.length ? step - 1 : -1;

  return (
    <div ref={ref} className="relative">
      <motion.figure
        initial={reduce ? false : { opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, ease: EASE, delay: 0.15 }}
        className="relative lg:pl-[33%]"
        aria-label="Illustrative example: a résumé re-set in a job description's wording"
      >
        {/* The stage: a soft grey plate with a fine dot grid, so the sheet
            and the job slip read as one product view on the white page. */}
        <div
          aria-hidden
          className="absolute -inset-x-[6px] -bottom-[16px] -top-[16px] rounded-[16px] bg-[var(--mist)] sm:-inset-x-[16px] sm:-bottom-[24px] sm:-top-[24px] lg:left-[18%] lg:-right-[16px]"
          style={{
            backgroundImage: "radial-gradient(rgba(0,0,0,0.09) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
        />

        {/* The résumé sheet */}
        <div className="relative rounded-[6px] bg-white p-[22px] shadow-[0_1px_0_rgba(0,0,0,0.04),0_40px_80px_-40px_rgba(0,0,0,0.35),0_0_0_1px_rgba(0,0,0,0.06)] sm:p-[30px]">
          <div className="flex items-start justify-between gap-md">
            <div className="flex flex-col gap-[7px]" aria-hidden>
              <span className="block h-[10px] w-[132px] rounded-full bg-[var(--ink)]" />
              <span className="block h-[6px] w-[196px] max-w-full rounded-full bg-[var(--line)]" />
            </div>
            <span className={`${EXAMPLE_TAG} shrink-0 text-[var(--slate-2)]`}>Example</span>
          </div>

          <p className={`${MONO} mt-[22px] text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Experience</p>
          <p className="mt-[6px] text-[13px] font-semibold text-[var(--ink)]">Backend Engineer, 2021 to present</p>

          <ul className="mt-[10px] flex flex-col gap-[10px]">
            {BULLETS.map((b, i) => {
              const tailored = step > i;
              return (
                <li key={b.term} className="relative pl-[14px]">
                  <motion.span
                    aria-hidden
                    className="absolute left-0 top-[3px] h-[calc(100%-6px)] w-[2px] origin-top rounded-full bg-[var(--blue)]"
                    initial={false}
                    animate={{ scaleY: tailored ? 1 : 0, opacity: tailored ? 1 : 0 }}
                    transition={{ duration: 0.5, ease: EASE }}
                  />
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.p
                      key={tailored ? "after" : "before"}
                      initial={reduce ? false : { opacity: 0, y: 6, filter: "blur(4px)" }}
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, filter: "blur(4px)" }}
                      transition={{ duration: 0.45, ease: EASE }}
                      className={`text-[13px] leading-[1.55] sm:text-[14px] ${active === i ? "text-[var(--ink)]" : "text-[#333333]"}`}
                    >
                      {tailored ? (
                        <>
                          {b.after[0]}
                          <mark className="rounded-[3px] bg-[var(--blue-soft)] px-[3px] font-medium text-[var(--blue)]">{b.after[1]}</mark>
                          {b.after[2]}
                        </>
                      ) : (
                        b.before
                      )}
                    </motion.p>
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>

          <p className={`${MONO} mt-[22px] text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Skills</p>
          <p className="mt-[6px] text-[13px] text-[#333333]">Python, PostgreSQL, Docker, AWS</p>

          {/* Match estimate */}
          <div className="mt-[24px] border-t border-[var(--line)] pt-[14px]">
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] font-medium text-[var(--slate)]">Job match estimate</span>
              <span className="flex items-baseline gap-[8px]" aria-hidden>
                <span
                  className={`${FIGURE} rounded-full bg-[var(--blue-soft)] px-[7px] py-[1px] text-[11px] font-semibold text-[var(--blue)] transition-opacity duration-300 ${
                    score > SCORES[0] ? "opacity-100" : "opacity-0"
                  }`}
                >
                  +{score - SCORES[0]}
                </span>
                <span className={`${FIGURE} text-[14px] font-semibold text-[var(--ink)]`}>{score}</span>
              </span>
            </div>
            <div className="mt-[8px] h-[4px] overflow-hidden rounded-full bg-[var(--mist)]" aria-hidden>
              <motion.div
                className="h-full origin-left rounded-full bg-[var(--blue)]"
                initial={false}
                animate={{ scaleX: score / 100 }}
                transition={{ duration: 0.8, ease: EASE }}
              />
            </div>
          </div>
        </div>

        {/* The job description slip, overlapping the sheet on a laptop. */}
        <motion.div
          initial={reduce ? false : { opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.9, ease: EASE, delay: 0.45 }}
          className="relative z-10 mt-md w-full rounded-[6px] bg-[var(--ink)] p-[18px] text-white shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)] lg:absolute lg:bottom-[48px] lg:left-0 lg:mt-0 lg:w-[36%]"
        >
          <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Job description</p>
          <p className="mt-[4px] text-[13px] font-semibold">Senior Backend Engineer</p>
          <ul className="mt-[12px] flex flex-col gap-[7px]">
            {BULLETS.map((b, i) => {
              const state = step > i ? "matched" : active === i ? "active" : "idle";
              return (
                <li key={b.term} className="flex items-center gap-[8px] text-[13px]">
                  <span
                    aria-hidden
                    className={`flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full transition-colors duration-300 ${
                      state === "matched" ? "bg-[var(--blue)]" : "bg-[var(--ink-line)]"
                    }`}
                  >
                    {state === "matched" && <Check size={10} weight="bold" />}
                  </span>
                  <span
                    className={`rounded-[3px] px-[4px] transition-colors duration-300 ${
                      state === "active" ? "bg-[var(--blue)] text-white" : state === "matched" ? "text-white" : "text-[var(--slate-2)]"
                    }`}
                  >
                    {b.term}
                  </span>
                </li>
              );
            })}
            <li className="flex items-start gap-[8px] text-[13px]">
              <MinusCircle size={16} className={`mt-[1px] shrink-0 transition-colors duration-300 ${step >= LAST ? "text-[var(--blue-on-dark)]" : "text-[var(--ink-line)]"}`} aria-hidden />
              <span className={step >= LAST ? "text-white" : "text-[var(--slate-2)]"}>
                {HELD}
                <span className="kx-collapse" data-open={step >= LAST} aria-hidden={step < LAST}>
                  <span className="block text-[12px] leading-snug text-[var(--slate-2)]">
                    Not on your résumé, so it is not written in.
                  </span>
                </span>
              </span>
            </li>
          </ul>
        </motion.div>
      </motion.figure>
    </div>
  );
}
