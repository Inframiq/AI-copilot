"use client";
import { useRef, useState } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReduced } from "./useReduced";
import { ArrowCounterClockwise, Warning } from "@phosphor-icons/react";
import { DISPLAY_FONT, EXAMPLE_TAG, EYEBROW, LEAD, MONO } from "./cta";

const PHRASES = ["Your experience.", "Your facts.", "Your story."];

const PROMISES = [
  "Every suggestion sits next to your original wording.",
  "You choose which suggestions to use, one by one.",
  "A number or skill your résumé does not support is flagged and starts switched off.",
  "KripaX's checks catch a lot, but not everything. Read the finished résumé before you send it.",
];

/**
 * Accuracy as a design principle: the headline lights phrase by phrase as
 * it scrolls through, then a suggestion that invents a figure shows how the
 * review handles it. Example content.
 */
export function Trust() {
  const reduce = useReduced();
  const ref = useRef<HTMLHeadingElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 40%"] });

  return (
    <section id="trust" className="scroll-mt-[68px] bg-white">
      <div className="mx-auto max-w-[1240px] px-gutter py-[112px] sm:py-[144px]">
        <p className={`${EYEBROW} text-[var(--blue)]`}>Accuracy</p>
        <h2
          ref={ref}
          className={`${DISPLAY_FONT} mt-md text-[clamp(44px,7.4vw,104px)] font-semibold leading-[0.98] tracking-[-0.045em] text-[var(--ink)]`}
        >
          {PHRASES.map((p, i) => (
            <Phrase key={p} text={p} index={i} progress={scrollYProgress} still={!!reduce} />
          ))}
        </h2>

        <div className="mt-[80px] grid gap-[56px] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-[80px]">
          <FlaggedDemo />
          <div>
            <p className={`${LEAD} text-[var(--slate)]`}>
              Tailoring rewords what you did. It does not add achievements, responsibilities or figures you
              never had.
            </p>
            <ul className="mt-xl flex flex-col">
              {PROMISES.map((p) => (
                <li key={p} className="border-t border-[var(--line)] py-md text-[16px] leading-[1.55] text-[var(--ink)]">
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function Phrase({ text, index, progress, still }: { text: string; index: number; progress: MotionValue<number>; still: boolean }) {
  const start = index / PHRASES.length;
  const opacity = useTransform(progress, [start, start + 1 / PHRASES.length], [0.14, 1]);
  return (
    <motion.span className={`block ${index === 2 ? "text-[var(--blue)]" : ""}`} style={still ? undefined : { opacity }}>
      {text}
    </motion.span>
  );
}

function FlaggedDemo() {
  const reduce = useReduced();
  const [figure, setFigure] = useState("");
  const [keepOriginal, setKeepOriginal] = useState(false);
  const typed = figure.trim();

  return (
    <div className="rounded-[8px] bg-[var(--mist)] p-lg sm:p-xl">
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-medium text-[var(--ink)]">A suggestion that adds a number</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>

      <div className="mt-lg grid grid-cols-2 gap-sm sm:gap-md">
        <div className="rounded-[6px] bg-white p-sm shadow-[0_0_0_1px_rgba(10,12,16,0.06)] sm:p-md">
          <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Your original</p>
          <p className="mt-sm text-[13px] leading-[1.55] text-[var(--ink)] sm:text-[15px]">Improved the onboarding flow for new users</p>
        </div>
        <motion.div
          initial={false}
          animate={{ opacity: keepOriginal ? 0.45 : 1 }}
          transition={{ duration: reduce ? 0 : 0.3 }}
          className="rounded-[6px] bg-white p-sm shadow-[0_0_0_1px_rgba(10,12,16,0.06)] sm:p-md"
        >
          <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Suggested</p>
          <p className="mt-sm text-[13px] leading-[1.55] text-[var(--ink)] sm:text-[15px]">
            Redesigned the onboarding flow for new users, raising activation by{" "}
            <span className="rounded-[3px] bg-[#fff1d6] px-[3px] font-medium text-[#8a5300] underline decoration-dotted underline-offset-2">
              {typed ? `${typed}%` : "25%"}
            </span>
          </p>
        </motion.div>
      </div>

      <div className="mt-md flex items-start gap-sm rounded-[6px] bg-white p-md text-[14px] leading-[1.55] text-[var(--ink)] shadow-[0_0_0_1px_rgba(10,12,16,0.06)]">
        <Warning size={18} weight="fill" className="mt-[1px] shrink-0 text-[#b26a00]" aria-hidden />
        <div className="min-w-0 flex-1">
          <p>
            {typed
              ? "Using the figure you entered."
              : "25% is not in your original, so this suggestion starts switched off. Add the real figure if you know it, or keep your original."}
          </p>
          <div className="mt-sm flex flex-wrap items-center gap-sm">
            <label className="flex items-center gap-xs">
              <span className="sr-only">Activation change, in percent</span>
              <input
                inputMode="decimal"
                value={figure}
                onChange={(e) => {
                  setFigure(e.target.value.replace(/[^\d.]/g, "").slice(0, 5));
                  setKeepOriginal(false);
                }}
                placeholder="Real figure"
                className={`${MONO} h-9 w-[120px] rounded-full bg-[var(--mist)] px-md text-[14px] text-[var(--ink)] outline-none ring-1 ring-inset ring-[var(--line)] placeholder:text-[var(--slate-2)] focus:ring-2 focus:ring-[var(--blue)]`}
              />
              <span className={`${MONO} text-[14px] text-[var(--slate)]`}>%</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setKeepOriginal(true);
                setFigure("");
              }}
              className="flex h-9 items-center gap-[6px] rounded-full px-md text-[14px] font-medium text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] transition-colors hover:ring-[var(--ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
            >
              <ArrowCounterClockwise size={14} aria-hidden />
              Keep original
            </button>
            {keepOriginal && <span className="text-[13px] text-[var(--slate)]">Your original wording stays.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
