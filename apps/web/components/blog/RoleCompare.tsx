"use client";
import { useRef, useState, type KeyboardEvent } from "react";
import { Check, X } from "@phosphor-icons/react";
import { MONO } from "@/components/marketing/cta";

type Part = "action" | "result" | "measure" | "scope";

interface Example {
  id: string;
  role: string;
  /** The tab label on phones. */
  short: string;
  terms: string[];
  generic: string;
  /** The tempting version: a number nobody measured. */
  invented: string;
  better: { text: string; part?: Part }[];
  evidence: string;
  /** What an interviewer will ask about the better bullet. */
  question: string;
}

const EXAMPLES: Example[] = [
  {
    id: "engineer",
    role: "Backend engineer",
    short: "Engineer",
    terms: ["latency", "PostgreSQL", "caching"],
    generic: "Worked on backend services and improved performance.",
    invented: "Improved system performance by 60%.",
    better: [
      { text: "Cut p95 API latency for the order service", part: "result" },
      { text: " from 820 ms to 310 ms", part: "measure" },
      { text: " by adding PostgreSQL indexes and a Redis read cache", part: "action" },
      { text: ", measured over 30 days of production traffic", part: "measure" },
      { text: "." },
    ],
    evidence: "Measured outcome, from monitoring",
    question: "How did you find which queries to index, and what did the cache cost you in freshness?",
  },
  {
    id: "analyst",
    role: "Data analyst",
    short: "Analyst",
    terms: ["SQL", "stakeholder reporting", "Power BI"],
    generic: "Responsible for creating reports and dashboards for management.",
    invented: "Increased sales visibility by 35% with data-driven dashboards.",
    better: [
      { text: "Built a weekly SQL and Power BI pipeline dashboard", part: "action" },
      { text: " for 4 regional sales managers", part: "scope" },
      { text: ", replacing a manual Excel report", part: "result" },
      { text: " that took 6 hours a week to compile", part: "measure" },
      { text: "." },
    ],
    evidence: "Operational scope and time saved",
    question: "Which decisions did the managers make from it that they couldn't make before?",
  },
  {
    id: "operations",
    role: "Operations / product",
    short: "Operations",
    terms: ["onboarding", "process design", "cross-functional"],
    generic: "Helped improve the customer onboarding process.",
    invented: "Improved onboarding efficiency by 45%.",
    better: [
      { text: "Mapped the 11-step merchant onboarding flow with sales and support", part: "action" },
      { text: ", removed 3 duplicate document requests", part: "result" },
      { text: ", and wrote the checklist", part: "action" },
      { text: " now used by the 8-person onboarding team", part: "scope" },
      { text: "." },
    ],
    evidence: "Specific, checkable result",
    question: "Why were the duplicate requests there, and who had to agree to remove them?",
  },
];

const PART: Record<Part, { label: string; mark: string; swatch: string }> = {
  result: { label: "Result", mark: "bg-[var(--blue-soft)] text-[var(--ink)]", swatch: "bg-[var(--blue-soft)] ring-1 ring-inset ring-[var(--blue)]/30" },
  measure: { label: "Measure", mark: "bg-transparent font-semibold text-[var(--blue)]", swatch: "bg-[var(--blue)]" },
  action: { label: "What you did", mark: "bg-transparent text-[var(--ink)] underline decoration-[var(--ink)] decoration-dotted decoration-1 underline-offset-[5px]", swatch: "border-b border-dotted border-[var(--ink)]" },
  scope: { label: "Scope", mark: "bg-[var(--mist)] text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]", swatch: "bg-[var(--mist)] ring-1 ring-inset ring-[var(--line)]" },
};

const LABEL = `${MONO} text-[11px] uppercase tracking-[0.12em]`;

/**
 * Three roles, each with the generic bullet, the tempting invented one and
 * the evidence-based rewrite, whose parts can be marked. Every role's text is
 * in the page for search engines and screen readers; only one shows at a time.
 */
export function RoleCompare() {
  const [active, setActive] = useState(0);
  const [marked, setMarked] = useState(true);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (active + step + EXAMPLES.length) % EXAMPLES.length;
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="my-xl overflow-hidden rounded-[12px] border border-[var(--line)] bg-white">
      <div className="border-b border-[var(--line)] bg-[var(--mist)] px-xs py-xs sm:px-md sm:py-sm">
        <div role="tablist" aria-label="Role" onKeyDown={onKey} className="flex gap-1">
          {EXAMPLES.map((ex, i) => (
            <button
              key={ex.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`role-tab-${ex.id}`}
              aria-label={ex.role}
              aria-selected={i === active}
              aria-controls={`role-panel-${ex.id}`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              className={`h-9 rounded-full px-sm text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] sm:px-md sm:text-[14px] ${
                i === active ? "bg-[var(--ink)] text-white" : "text-[var(--slate)] hover:text-[var(--ink)]"
              }`}
            >
              <span className="sm:hidden">{ex.short}</span>
              <span className="hidden sm:inline">{ex.role}</span>
            </button>
          ))}
        </div>
      </div>

      {EXAMPLES.map((ex, i) => (
        <div
          key={ex.id}
          role="tabpanel"
          id={`role-panel-${ex.id}`}
          aria-labelledby={`role-tab-${ex.id}`}
          hidden={i !== active}
          className="px-md py-lg sm:px-lg"
        >
          <p className="text-[13px] text-[var(--slate)]">
            <span className={`${LABEL} mr-xs text-[var(--slate-2)]`}>Posting asks for</span>
            {ex.terms.map((t, j) => (
              <span key={t}>
                {j > 0 && ", "}
                <span className="font-medium text-[var(--ink)]">{t}</span>
              </span>
            ))}
          </p>

          <div className="mt-md grid grid-cols-2 gap-xs sm:gap-sm">
            <div className="rounded-[8px] border border-[var(--line)] p-sm sm:p-md">
              <p className={`${LABEL} text-[var(--slate-2)]`}>Generic</p>
              <p className="mt-xs text-[13px] leading-[1.5] text-[var(--slate)] sm:text-[15px] sm:leading-[1.55]">{ex.generic}</p>
            </div>
            <div className="rounded-[8px] border border-dashed border-[var(--line)] p-sm sm:p-md">
              <p className={`${LABEL} flex items-center gap-1 text-[var(--slate-2)]`}>
                <X size={12} weight="bold" aria-hidden className="shrink-0" /> Invented
              </p>
              <p className="mt-xs text-[13px] leading-[1.5] text-[var(--slate)] line-through decoration-[var(--slate-2)] sm:text-[15px] sm:leading-[1.55]">
                {ex.invented}
              </p>
            </div>
          </div>

          <div className="mt-sm rounded-[8px] border border-[var(--ink)] p-md">
            <p className={`${LABEL} flex items-center gap-1 text-[var(--blue)]`}>
              <Check size={12} weight="bold" aria-hidden /> Evidence-based
            </p>
            <p className="mt-xs text-[16px] leading-[1.75] text-[var(--ink)] sm:text-[17px]">
              {ex.better.map((seg, j) =>
                seg.part && marked ? (
                  <mark key={j} className={`rounded-[3px] px-[1px] ${PART[seg.part].mark}`}>
                    {seg.text}
                  </mark>
                ) : (
                  <span key={j}>{seg.text}</span>
                ),
              )}
            </p>
            <p className="mt-sm text-[13px] text-[var(--slate)]">
              <span className={`${LABEL} mr-xs text-[var(--slate-2)]`}>Evidence</span>
              {ex.evidence}
            </p>
          </div>

          <p className="mt-md border-l-2 border-[var(--blue)] pl-md text-[14px] leading-[1.6] text-[var(--slate)]">
            <span className="font-medium text-[var(--ink)]">The interview question it invites: </span>
            {ex.question}
          </p>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-x-lg gap-y-xs border-t border-[var(--line)] px-md py-sm sm:px-lg">
        {marked ? (
          <ul aria-label="Key" className="flex flex-wrap gap-x-md gap-y-xs">
            {(Object.keys(PART) as Part[]).map((p) => (
              <li key={p} className="flex items-center gap-xs text-[12px] text-[var(--slate)]">
                <span aria-hidden className={`inline-block h-[10px] w-[14px] rounded-[2px] ${PART[p].swatch}`} />
                {PART[p].label}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-[12px] text-[var(--slate)]">Mark the parts to see how the line is built.</span>
        )}
        <button
          type="button"
          aria-pressed={marked}
          onClick={() => setMarked((v) => !v)}
          className="h-8 rounded-full px-md text-[13px] font-medium text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] transition-colors hover:ring-[var(--ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
        >
          {marked ? "Hide the parts" : "Show the parts"}
        </button>
      </div>
    </div>
  );
}
