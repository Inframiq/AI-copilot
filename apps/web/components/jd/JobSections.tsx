"use client";
import { useState } from "react";
import {
  Briefcase, Certificate, Check, CircleHalf, GraduationCap, ListChecks, MagnifyingGlass, Minus, Star, UsersThree, Wrench, type Icon,
} from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";
import type { JobAsk, JobSection } from "@career-copilot/types";

const SECTION: Record<JobSection["key"], { title: string; icon: Icon }> = {
  title: { title: "Job title", icon: Briefcase },
  skills: { title: "Skills and tools", icon: Wrench },
  keywords: { title: "Keywords", icon: MagnifyingGlass },
  preferred: { title: "Nice to have", icon: Star },
  certifications: { title: "Certifications", icon: Certificate },
  experience: { title: "Experience and education", icon: GraduationCap },
  soft_skills: { title: "Soft skills", icon: UsersThree },
  responsibilities: { title: "Responsibilities", icon: ListChecks },
};
const STATUS = {
  matched: { icon: Check, chip: "jd-chip-have", said: "on the resume" },
  partial: { icon: CircleHalf, chip: "jd-chip-part", said: "partly shown" },
  missing: { icon: Minus, chip: "jd-chip-need", said: "not on the resume" },
} as const;
const RANK = { matched: 0, partial: 1, missing: 2 } as const;
/** Sections whose missing parts can go on the learning path. */
const LEARNABLE: JobSection["key"][] = ["skills", "preferred", "keywords", "certifications"];

/** What the score line under the match counts: skills and keywords. */
export function skillCounts(sections: readonly JobSection[]) {
  const items = sections.filter((s) => s.key === "skills" || s.key === "preferred" || s.key === "keywords").flatMap((s) => s.items);
  const matched = items.filter((i) => i.status === "matched").length;
  return { matched, missing: items.length - matched, of: "skills and keywords" };
}

function StatusIcon({ status, size = 11 }: { status: JobAsk["status"]; size?: number }) {
  if (!status) return null;
  const { icon: Mark } = STATUS[status];
  return <Mark aria-hidden size={size} weight="bold" className="shrink-0" />;
}

const said = (a: JobAsk) => (a.status ? STATUS[a.status].said : "");

/** "security assessment" starts with a capital; a name with a spelling of its
 * own ("eJPT", "dbt") is left as it is. */
const shown = (name: string) =>
  /^[a-z]+(?:[\s-]|$)/.test(name) && name.length > 4 ? name[0].toUpperCase() + name.slice(1) : name;

/** Chips a section shows before "Show more". */
const SHORT = 14;

/**
 * Everything a job asks for, a section for each kind, with where the resume
 * stands on every part: the account of the match score beside it.
 */
export function JobSections({
  sections,
  action,
}: {
  sections: readonly JobSection[];
  /** Beside a skill, keyword or certification the resume lacks. */
  action?: (name: string) => React.ReactNode;
}) {
  const [open, setOpen] = useState<Partial<Record<JobSection["key"], boolean>>>({});
  return (
    <div className="flex min-w-0 flex-col gap-lg">
      <p aria-hidden className="flex flex-wrap gap-x-md gap-y-xs text-caption font-normal text-on-surface-variant">
        {(["matched", "partial", "missing"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={`grid h-4 w-4 place-items-center rounded ${STATUS[s].chip}`}>
              <StatusIcon status={s} size={10} />
            </span>
            {STATUS[s].said[0].toUpperCase() + STATUS[s].said.slice(1)}
          </span>
        ))}
      </p>
      {sections.map((section) => {
        const { title, icon: SectionIcon } = SECTION[section.key];
        const checked = section.items.filter((i) => i.status);
        const met = checked.filter((i) => i.status === "matched").length;
        const items = [...section.items].sort((a, b) => (a.status ? RANK[a.status] : 3) - (b.status ? RANK[b.status] : 3));
        // The parts the person has first; for the duties, the posting's order.
        const folded = !open[section.key] && items.length > SHORT + 2;
        const duties = section.key === "responsibilities";
        return (
          <section key={section.key} aria-label={title} className="flex min-w-0 flex-col gap-sm">
            <h3 className="flex flex-wrap items-center gap-x-1.5 text-label-md font-semibold text-on-surface">
              <span aria-hidden className="grid h-5 w-5 place-items-center rounded-md bg-surface-container text-on-surface-variant">
                <SectionIcon size={13} />
              </span>
              {title}
              {checked.length > 0 && section.key !== "title" && (
                <span className="tabular font-normal text-on-surface-variant">
                  {section.any_one ? (met > 0 ? "Met - any one is enough" : "Any one is enough") : `${met} of ${checked.length}`}
                </span>
              )}
            </h3>
            {duties ? (
              <ul className="flex flex-col gap-1.5">
                {section.items.map((a) => (
                  <li key={a.name} className="flex items-start gap-sm text-body-sm text-on-surface">
                    <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded ${a.status ? STATUS[a.status].chip : ""}`}>
                      <StatusIcon status={a.status} size={10} />
                    </span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{shown(a.name)}</span>
                    {said(a) && <span className="sr-only">{`(${said(a)})`}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {(folded ? items.slice(0, SHORT) : items).map((a) => {
                  const button = a.status && a.status !== "matched" && LEARNABLE.includes(section.key) ? action?.(a.name) : null;
                  return (
                    <li
                      key={a.name}
                      className={`flex max-w-full items-center gap-xs rounded-md py-0.5 text-label-sm font-medium [overflow-wrap:anywhere] ${
                        a.status ? STATUS[a.status].chip : "bg-surface-container text-on-surface"
                      } ${button ? "pl-sm pr-1" : "px-sm"}`}
                    >
                      <StatusIcon status={a.status} />
                      {shown(a.name)}
                      {said(a) && <span className="sr-only">{`(${said(a)})`}</span>}
                      {button}
                    </li>
                  );
                })}
                {items.length > SHORT + 2 && (
                  <li>
                    <button
                      type="button"
                      aria-expanded={!folded}
                      aria-label={folded ? `Show all ${items.length} in ${title}` : `Show fewer in ${title}`}
                      onClick={() => setOpen({ ...open, [section.key]: folded })}
                      className={`tap rounded-md px-sm py-0.5 text-label-sm font-medium text-primary hover:underline ${FOCUS_RING}`}
                    >
                      {folded ? `Show ${items.length - SHORT} more` : "Show fewer"}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
