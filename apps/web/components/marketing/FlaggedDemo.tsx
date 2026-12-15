"use client";
import { useState } from "react";
import { motion } from "motion/react";
import { ArrowCounterClockwise, Warning } from "@phosphor-icons/react";
import { useReduced } from "./useReduced";
import { EXAMPLE_TAG, FIGURE, LABEL } from "./cta";

/**
 * A suggestion that adds a figure the original never had: flagged and
 * switched off until the visitor types the real figure or keeps the
 * original. Example content; on the landing page and the Accuracy page.
 */
export function FlaggedDemo() {
  const reduce = useReduced();
  const [figure, setFigure] = useState("");
  const [keepOriginal, setKeepOriginal] = useState(false);
  const typed = figure.trim();

  return (
    <div className="@container">
    <div className="rounded-[8px] bg-[var(--mist)] p-md @min-[440px]:p-xl">
      <div className="flex items-center justify-between gap-sm">
        <span className="text-[14px] font-medium text-[var(--ink)]">A suggestion that adds a number</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>

      <div className="mt-lg grid grid-cols-2 gap-sm @min-[440px]:gap-md">
        <div className="rounded-[6px] bg-white p-sm shadow-[0_0_0_1px_rgba(0,0,0,0.06)] @min-[440px]:p-md">
          <p className={`${LABEL} text-[var(--slate)]`}>Your original</p>
          <p className="mt-sm text-[13px] leading-[1.55] text-[var(--ink)] @min-[440px]:text-[15px]">Improved the onboarding flow for new users</p>
        </div>
        <motion.div
          initial={false}
          animate={{ opacity: keepOriginal ? 0.45 : 1 }}
          transition={{ duration: reduce ? 0 : 0.3 }}
          className="rounded-[6px] bg-white p-sm shadow-[0_0_0_1px_rgba(0,0,0,0.06)] @min-[440px]:p-md"
        >
          <p className={`${LABEL} text-[var(--slate)]`}>Suggested</p>
          <p className="mt-sm text-[13px] leading-[1.55] text-[var(--ink)] @min-[440px]:text-[15px]">
            Redesigned the onboarding flow for new users, raising activation by{" "}
            <span className="rounded-[3px] bg-[#fff1d6] px-[3px] font-medium text-[#8a5300] underline decoration-dotted underline-offset-2">
              {typed ? `${typed}%` : "25%"}
            </span>
          </p>
        </motion.div>
      </div>

      <div className="mt-md flex items-start gap-sm rounded-[6px] bg-white p-md text-[14px] leading-[1.55] text-[var(--ink)] shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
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
                className={`${FIGURE} h-9 w-[120px] rounded-full bg-[var(--mist)] px-md text-[14px] text-[var(--ink)] outline-none ring-1 ring-inset ring-[var(--line)] placeholder:text-[var(--slate-2)] focus:ring-2 focus:ring-[var(--blue)]`}
              />
              <span className={`${FIGURE} text-[14px] text-[var(--slate)]`}>%</span>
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
    </div>
  );
}
