"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReduced } from "./useReduced";
import { EYEBROW, H2, MONO } from "./cta";

/**
 * The six steps from upload to interview, joined by one line that draws
 * as the section scrolls through: across on a laptop, down on a phone.
 * Each step's marker fills when the line reaches it.
 */
const STEPS = [
  { title: "Upload your résumé", text: "A PDF becomes editable sections." },
  { title: "Add the job description", text: "Paste the posting and name it." },
  { title: "Analyze the match", text: "See which requirements you meet." },
  { title: "Review and tailor", text: "Choose the rewrites, skills and fixes to keep." },
  { title: "Save and export", text: "Keep it with the job. Download a PDF." },
  { title: "Prepare for the interview", text: "Questions from the job and your résumé." },
];

export function Workflow() {
  const reduce = useReduced();
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 55%"] });
  const progress = useTransform(scrollYProgress, (v) => (reduce ? 1 : v));

  return (
    <section id="how" className="scroll-mt-[68px] bg-[var(--mist)]">
      <div className="mx-auto max-w-[1240px] px-gutter py-[112px] sm:py-[144px]">
        <p className={`${EYEBROW} text-[var(--blue)]`}>How it works</p>
        <h2 className={`${H2} mt-md max-w-[44rem] text-[var(--ink)]`}>Six steps from résumé to interview.</h2>

        <ol ref={ref} className="relative mt-[72px] grid gap-xl pl-[36px] lg:grid-cols-6 lg:gap-md lg:pl-0 lg:pt-[44px]">
          {/* The line: down the left on a phone, across the top on a laptop. */}
          <span aria-hidden className="absolute bottom-0 left-[9px] top-0 w-px bg-[var(--line)] lg:left-0 lg:right-0 lg:top-[9px] lg:h-px lg:w-auto" />
          <motion.span
            aria-hidden
            style={{ scaleY: progress }}
            className="absolute bottom-0 left-[9px] top-0 w-px origin-top bg-[var(--blue)] lg:hidden"
          />
          <motion.span
            aria-hidden
            style={{ scaleX: progress }}
            className="absolute left-0 right-0 top-[9px] hidden h-px origin-left bg-[var(--blue)] lg:block"
          />
          {STEPS.map((s, i) => (
            <Step key={s.title} index={i} title={s.title} text={s.text} progress={progress} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function Step({ index, title, text, progress }: { index: number; title: string; text: string; progress: MotionValue<number> }) {
  const at = index / (STEPS.length - 1);
  const fill = useTransform(progress, [Math.max(0, at - 0.04), at], [0, 1]);
  return (
    <li className="relative">
      <span
        aria-hidden
        className="absolute -left-[36px] top-0 flex h-[19px] w-[19px] items-center justify-center rounded-full border border-[var(--line)] bg-[var(--mist)] lg:-top-[44px] lg:left-0"
      >
        <motion.span style={{ scale: fill }} className="h-[11px] w-[11px] rounded-full bg-[var(--blue)]" />
      </span>
      <p className={`${MONO} text-[12px] text-[var(--slate-2)]`}>{String(index + 1).padStart(2, "0")}</p>
      <p className="mt-[6px] text-[17px] font-semibold leading-[1.3] tracking-[-0.01em] text-[var(--ink)]">{title}</p>
      <p className="mt-[6px] text-[14px] leading-[1.5] text-[var(--slate)]">{text}</p>
    </li>
  );
}
