"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReduced } from "./useReduced";
import { DISPLAY_FONT, LEAD } from "./cta";
import { FlaggedDemo } from "./FlaggedDemo";
import { MoreLink } from "./MoreLink";

const PHRASES = ["Your experience.", "Your facts.", "Your story."];

const RULES = [
  { title: "Side by side", text: "Every suggestion sits next to your original wording." },
  { title: "No invented facts", text: "A figure or skill your résumé does not support is flagged and starts switched off." },
  {
    title: "Not an ATS score",
    text: "The job match estimate is KripaX's own measure of keyword coverage, not a score from any applicant tracking system.",
  },
  { title: "You read it last", text: "Checks catch a lot, not everything. Read the finished résumé before you send it." },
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
      <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
        <div className="grid gap-[40px] md:grid-cols-2 md:items-center md:gap-[calc(var(--columns)*0.9)]">
          <div>
            <h2
              ref={ref}
              className={`${DISPLAY_FONT} text-[clamp(34px,9.6vw,72px)] md:text-[clamp(40px,5vw,72px)] 3xl:text-[84px] font-semibold leading-[0.98] tracking-[-0.045em] text-[var(--ink)]`}
            >
              {PHRASES.map((p, i) => (
                <Phrase key={p} text={p} index={i} progress={scrollYProgress} still={!!reduce} />
              ))}
            </h2>
            <p className={`${LEAD} mt-lg text-[var(--slate)]`}>Tailoring rewords what you did. You stay the author.</p>
            <MoreLink href="/accuracy" className="mt-md">The rules KripaX keeps</MoreLink>
          </div>
          {/* Phones: the rules below say it; the worked example joins from 768px. */}
          <div className="max-md:hidden">
            <FlaggedDemo />
          </div>

        </div>

        <ul className="mt-[40px] grid grid-cols-1 gap-x-md gap-y-lg sm:grid-cols-2 sm:gap-x-xl md:mt-[56px] lg:mt-[80px] lg:grid-cols-4">
          {RULES.map((r) => (
            <li key={r.title} className="border-t border-[var(--ink)] pt-md">
              <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--ink)] sm:text-[18px]">{r.title}</h3>
              <p className="mt-[6px] text-[14px] leading-[1.55] text-[var(--slate)] sm:text-[15px]">{r.text}</p>
            </li>
          ))}
        </ul>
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
