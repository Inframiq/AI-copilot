"use client";
import { useState } from "react";
import { FIGURE, MONO } from "@/components/marketing/cta";

interface Rung {
  id: string;
  ask: string;
  title: string;
  example: string;
  pattern: string;
  check: string;
}

const RUNGS: Rung[] = [
  {
    id: "measured",
    ask: "I measured the result",
    title: "A measured outcome",
    example: "Cut monthly close from 9 days to 6.",
    pattern: "Result, from what to what, by doing what.",
    check: "Could you show the report, dashboard or record the number came from?",
  },
  {
    id: "scope",
    ask: "I know the scale, not the result",
    title: "Operational scope",
    example: "Reconciled 1,200 vendor invoices a month across 3 entities.",
    pattern: "What you did, how much or how often, for whom.",
    check: "Volume, frequency, users, budget or team size: is each one a count you know?",
  },
  {
    id: "neither",
    ask: "Neither was measured",
    title: "A specific, checkable result",
    example: "Wrote the reconciliation template adopted as the standard for the finance team.",
    pattern: "What you did, and what happened to it afterwards.",
    check: "Would a former manager confirm it if asked?",
  },
];

/**
 * Which evidence does this point have? The reader picks, and the ladder shows
 * the strongest honest way to write it. All three rungs stay in the page; the
 * picked one opens.
 */
export function EvidenceLadder() {
  const [picked, setPicked] = useState(RUNGS[0].id);

  return (
    <fieldset className="my-xl rounded-[12px] border border-[var(--line)] p-md sm:p-lg">
      <legend className={`${MONO} px-xs text-[11px] uppercase tracking-[0.12em] text-[var(--slate-2)]`}>
        What evidence does your point have?
      </legend>
      <ol className="flex flex-col gap-sm">
        {RUNGS.map((r, i) => {
          const on = r.id === picked;
          return (
            <li key={r.id}>
              <label
                className={`flex cursor-pointer items-start gap-md rounded-[8px] p-md transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--blue)] ${
                  on ? "bg-[var(--blue-soft)]" : "hover:bg-[var(--mist)]"
                }`}
              >
                <input
                  type="radio"
                  name="evidence-rung"
                  value={r.id}
                  checked={on}
                  onChange={() => setPicked(r.id)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={`${FIGURE} mt-[2px] flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                    on ? "bg-[var(--blue)] text-white" : "bg-[var(--mist)] text-[var(--slate)] ring-1 ring-inset ring-[var(--line)]"
                  }`}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-[var(--ink)]">
                    {r.title} <span className="font-normal text-[var(--slate)]">({r.ask})</span>
                  </span>
                  <span className="mt-1 block text-[15px] leading-[1.55] text-[var(--ink-2)]">&ldquo;{r.example}&rdquo;</span>
                  <span hidden={!on} className="mt-sm block text-[14px] leading-[1.6] text-[var(--slate)]">
                    <span className="block">
                      <span className="font-medium text-[var(--ink)]">Shape: </span>
                      {r.pattern}
                    </span>
                    <span className="mt-1 block">
                      <span className="font-medium text-[var(--ink)]">Before you write it: </span>
                      {r.check}
                    </span>
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}
