"use client";
import { useState } from "react";
import * as Slider from "@radix-ui/react-slider";
import { AnimatePresence, motion } from "motion/react";
import { useReduced } from "./useReduced";
import { EXAMPLE_TAG, MONO } from "./cta";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * A working copy of the Humanize control: drag between Natural and ATS Max
 * and the same point is reworded closer to your own phrasing or closer to
 * the job's exact keywords. The facts (what was built, the numbers) never
 * move; only the wording does. Example content.
 */
const VERSIONS = [
  {
    upTo: 33,
    name: "Natural",
    parts: ["Set up automated ", "deployment pipelines", " that cut release time from 2 hours to 15 minutes"],
  },
  {
    upTo: 66,
    name: "Balanced",
    parts: ["Built automated ", "CI/CD pipelines", " that cut release time from 2 hours to 15 minutes"],
  },
  {
    upTo: 100,
    name: "ATS Max",
    parts: ["Built ", "CI/CD pipelines for continuous integration and delivery", ", cutting release time from 2 hours to 15 minutes"],
  },
] as const;

export function HumanizeDemo() {
  const reduce = useReduced();
  const [value, setValue] = useState(50);
  const version = VERSIONS.find((v) => value <= v.upTo) ?? VERSIONS[2];

  return (
    <div className="rounded-[8px] bg-white p-lg shadow-[0_0_0_1px_rgba(10,12,16,0.06),0_30px_60px_-40px_rgba(10,12,16,0.35)] sm:p-xl">
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-medium text-[var(--ink)]">Humanize level</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Try it</span>
      </div>

      <Slider.Root
        value={[value]}
        onValueChange={([v]) => setValue(v)}
        min={0}
        max={100}
        step={1}
        aria-label="Humanize level"
        className="relative mt-lg flex h-6 w-full touch-none select-none items-center"
      >
        <Slider.Track className="relative h-[4px] grow overflow-hidden rounded-full bg-[var(--mist)]">
          <Slider.Range className="absolute h-full rounded-full bg-[var(--blue)]" />
        </Slider.Track>
        <Slider.Thumb className="block h-6 w-6 cursor-grab rounded-full border-2 border-[var(--blue)] bg-white shadow-[0_4px_12px_-4px_rgba(41,82,255,0.6)] transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] active:cursor-grabbing" />
      </Slider.Root>
      <div className={`${MONO} mt-sm flex justify-between text-[12px] text-[var(--slate-2)]`}>
        <span>Natural</span>
        <span>ATS Max</span>
      </div>

      <div className="mt-lg min-h-[96px] rounded-[6px] bg-[var(--mist)] p-md">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={version.name}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="text-[15px] leading-[1.6] text-[var(--ink)]"
            aria-live="polite"
          >
            {version.parts[0]}
            <mark className="rounded-[3px] bg-[var(--blue-soft)] px-[3px] text-[var(--blue)]">{version.parts[1]}</mark>
            {version.parts[2]}
          </motion.p>
        </AnimatePresence>
      </div>
      <p className="mt-sm text-[13px] text-[var(--slate)]">
        <span className={`${MONO} text-[var(--ink)]`}>{version.name}</span>. The work and the figures stay the
        same at every level.
      </p>
    </div>
  );
}
