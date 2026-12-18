"use client";
import { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
import { useReduced } from "./useReduced";
import { ArrowRight } from "@phosphor-icons/react";
import { CTA_ON_DARK, CTA_SIZE_LG, DISPLAY_FONT } from "./cta";

/**
 * The close: a row of identical résumé outlines slides past as the section
 * scrolls in, and the one in the middle is the only one set for its job.
 * Then the headline and the one action.
 */
const SHEETS = 9;

export function FinalCta() {
  const reduce = useReduced();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const x = useTransform(scrollYProgress, [0, 1], ["6%", "-6%"]);

  return (
    <section ref={ref} data-cta-end className="relative overflow-hidden bg-[var(--ink)] text-white">
      <motion.div
        aria-hidden
        style={reduce ? undefined : { x }}
        className="pointer-events-none flex justify-center gap-[18px] pt-[64px] sm:gap-[28px] lg:pt-[88px]"
      >
        {Array.from({ length: SHEETS }, (_, i) => {
          const mid = i === Math.floor(SHEETS / 2);
          return (
            <div
              key={i}
              className={`flex h-[120px] w-[86px] shrink-0 flex-col gap-[7px] rounded-[3px] p-[12px] sm:h-[168px] sm:w-[120px] ${
                mid ? "bg-white" : "border border-[var(--ink-line)]"
              }`}
            >
              <span className={`h-[6px] w-[55%] rounded-full ${mid ? "bg-[var(--ink)]" : "bg-[var(--ink-line)]"}`} />
              {[90, 76, 84, 60].map((w, j) => (
                <span
                  key={j}
                  style={{ width: `${w}%` }}
                  className={`h-[4px] rounded-full ${mid ? (j === 1 ? "bg-[var(--blue)]" : "bg-[var(--line)]") : "bg-[var(--ink-line)]"}`}
                />
              ))}
            </div>
          );
        })}
      </motion.div>

      <div className="mx-auto max-w-[var(--page)] px-gutter pb-[calc(var(--section)*1.125)] pt-[48px] text-center lg:pt-[72px]">
        <h2 className={`${DISPLAY_FONT} mx-auto max-w-[16ch] text-[clamp(38px,6.4vw,88px)] font-semibold leading-[1] tracking-[-0.045em] 3xl:text-[100px]`}>
          Stop sending the same résumé everywhere.
        </h2>
        <p className="mx-auto mt-lg max-w-[30rem] text-[17px] leading-[1.6] text-[#b5b5b5] sm:text-[19px]">
          Bring the résumé you have. Leave with one written for the job in front of you.
        </p>
        <div className="mt-xl flex flex-col items-center justify-center gap-md sm:flex-row">
          <Link href="/register" className={`${CTA_ON_DARK} ${CTA_SIZE_LG} group w-full sm:w-auto`}>
            Get started free
            <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
          <Link href="/login" className="py-[8px] text-[15px] font-medium text-[#b5b5b5] underline-offset-4 transition-colors hover:text-white hover:underline">
            I already have an account
          </Link>
        </div>
      </div>
    </section>
  );
}
