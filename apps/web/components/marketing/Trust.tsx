"use client";
import { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReduced } from "./useReduced";
import { ArrowRight } from "@phosphor-icons/react";
import { DISPLAY_FONT, EYEBROW, LEAD } from "./cta";
import { FlaggedDemo } from "./FlaggedDemo";

const PHRASES = ["Your experience.", "Your facts.", "Your story."];

const PROMISES = [
  "Every suggestion sits next to your original wording.",
  "A figure or skill your résumé does not support is flagged and starts switched off.",
  "The job match estimate is KripaX's own measure of keyword coverage, not a score from any applicant tracking system.",
  "Checks catch a lot, not everything. Read the finished résumé before you send it.",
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
            <p className={`${LEAD} text-[var(--slate)]`}>Tailoring rewords what you did. You stay the author.</p>
            <Link href="/accuracy" className="group mt-lg inline-flex items-center gap-xs text-[15px] font-semibold text-[var(--ink)] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]">
              The rules KripaX keeps
              <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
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
