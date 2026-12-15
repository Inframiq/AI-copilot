"use client";
import { useId } from "react";
import { motion } from "motion/react";
import { useReduced } from "./useReduced";

/** One choice out of a few: a grey track with a white key that slides to the choice. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const id = useId();
  const reduce = useReduced();
  return (
    <div role="group" aria-label={label} className={`flex rounded-[10px] bg-[#ebebeb] p-[3px] ${className}`}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={`relative min-h-[40px] flex-1 whitespace-nowrap rounded-[7px] px-[10px] text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] ${
            o === value ? "text-[var(--ink)]" : "text-[var(--slate)] hover:text-[var(--ink)]"
          }`}
        >
          {o === value && (
            <motion.span
              aria-hidden
              layoutId={id}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 42 }}
              className="absolute inset-0 rounded-[7px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.08)]"
            />
          )}
          <span className="relative">{o}</span>
        </button>
      ))}
    </div>
  );
}
