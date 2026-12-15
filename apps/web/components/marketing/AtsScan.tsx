"use client";
import { useRef } from "react";
import Image from "next/image";
import { useInView } from "motion/react";
import { Check, Warning } from "@phosphor-icons/react";
import { EXAMPLE_TAG } from "./cta";

/**
 * A résumé read the way an ATS reads it: a line sweeps down the sheet once
 * and each part is marked with what came out of it. One job has no dates,
 * which is what the example score beside it loses points for. The motion is
 * CSS (globals.css, .kx-scan); reduced motion shows the finished reading.
 */
const ROWS: { tag: string; ok: boolean; body: React.ReactNode; grow?: string }[] = [
  {
    tag: "Name", ok: true,
    body: <span className="text-[18px] font-bold leading-[1.2] text-black sm:text-[22px]">Priya Sharma</span>,
  },
  { tag: "Contact", ok: true, body: "priya@example.com | Hyderabad" },
  {
    tag: "Job title", ok: true,
    body: (
      <>
        <span className="mb-[6px] block border-b border-[#1c1c1c] pb-[2px] font-bold text-black">Experience</span>
        <span className="font-bold text-black">Data Analyst, Example Retail</span>
      </>
    ),
  },
  { tag: "No dates found", ok: false, body: <span className="block h-[20px] rounded-[3px] border border-dashed border-[#b26a00] bg-[#fff6e5]" /> },
  {
    tag: "Points", ok: true,
    body: (
      <>
        <span className="block">• Wrote SQL queries for weekly reports on delivery delays</span>
        <span className="block">• Automated the monthly returns summary</span>
      </>
    ),
  },
  {
    tag: "Skills", ok: true,
    body: (
      <>
        <span className="mb-[6px] block border-b border-[#1c1c1c] pb-[2px] font-bold text-black">Skills</span>
        SQL, Excel, Google Sheets
      </>
    ),
  },
];

export function AtsScan() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.45 });

  return (
    <div className="@container">
    <div ref={ref} data-seen={seen} className="kx-scan relative isolate overflow-hidden rounded-[18px] bg-[var(--ink-2)] p-md @min-[440px]:p-xl">
      {/* Layered sheets behind the scan; the gradient keeps the readings beside the sheet legible. */}
      <Image src="/photos/layered-sheets-dark.jpg" alt="" fill sizes="(min-width: 1680px) 650px, (min-width: 1240px) 560px, (min-width: 768px) 46vw, 100vw" className="-z-20 object-cover" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(10,10,10,0.35),rgba(10,10,10,0.62)_45%,rgba(10,10,10,0.82))]" />
      <div className="flex items-center justify-between text-[13px] text-[#d6d6d6]">
        <span>my-resume.pdf</span>
        <span className={EXAMPLE_TAG}>Example</span>
      </div>
      <div className="relative mt-md grid grid-cols-[minmax(0,1fr)_112px] @min-[440px]:grid-cols-[minmax(0,1fr)_148px]">
        {/* The sheet is the first column's background; rows span sheet and reading, so each tag sits level with its line. */}
        <div aria-hidden className="absolute inset-y-0 left-0 right-[112px] rounded-[4px] bg-white @min-[440px]:right-[148px]" />
        <div aria-hidden className="kx-scan-line pointer-events-none absolute inset-y-0 left-0 right-[112px] z-10 @min-[440px]:right-[148px]">
          <span className="block h-[2px] bg-[var(--blue)] shadow-[0_0_16px_2px_rgba(41,82,255,0.55)]" />
        </div>
        <ul className="relative col-span-2 flex flex-col py-[10px]">
          {ROWS.map((r, i) => (
            <li key={r.tag} className="grid grid-cols-[minmax(0,1fr)_112px] items-center @min-[440px]:grid-cols-[minmax(0,1fr)_148px]">
              <div className="px-[14px] py-[8px] font-[Georgia,'Times_New_Roman',serif] text-[12px] leading-[1.5] text-[#1c1c1c] @min-[440px]:px-[26px] @min-[440px]:py-[9px] @min-[440px]:text-[14px]">{r.body}</div>
              <div className="kx-scan-tag flex items-center gap-[6px] text-[12px] font-medium leading-[1.25] @min-[440px]:text-[13px]" style={{ transitionDelay: `${0.25 + i * 0.3}s` }}>
                <span aria-hidden className={`h-px w-[10px] shrink-0 @min-[440px]:w-[18px] ${r.ok ? "bg-[var(--blue-on-dark)]" : "bg-[#ffb54a]"}`} />
                {r.ok ? (
                  <Check size={13} weight="bold" className="shrink-0 text-[var(--blue-on-dark)]" aria-hidden />
                ) : (
                  <Warning size={14} weight="fill" className="shrink-0 text-[#ffb54a]" aria-hidden />
                )}
                <span className={r.ok ? "text-white" : "text-[#ffcf8a]"}>{r.tag}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-md border-t border-white/15 pt-md text-[13px] leading-[1.5] text-[#d6d6d6] @min-[440px]:text-[14px]">
        <span className="font-semibold text-white">Fix first:</span> This job has no dates a parser can read.
      </p>
    </div>
    </div>
  );
}
