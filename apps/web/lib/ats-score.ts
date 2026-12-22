import type { AtsCheckItem, AtsFinding, AtsReport } from "@career-copilot/types";

/** How a score reads. KripaX's own bands: no ATS gives a score. */
export interface Band {
  label: string;
  line: string;
  tone: "good" | "fair" | "low";
}

/** A scan or a picture of a résumé: nothing else could be checked, and
 * there is no text to tailor. */
export function isUnreadable(report: AtsReport): boolean {
  return report.checks.some((c) => c.findings.some((f) => f.id === "no-text"));
}

export function band(report: AtsReport): Band {
  const { score } = report;
  if (isUnreadable(report)) return { label: "Not readable", line: "An ATS gets no text from this file.", tone: "low" };
  // What comes first outranks the number: never "Strong" beside it.
  const first = report.areas.some((a) => a.status === "fail");
  // Whether it is the reading that fails, or what there is to read.
  const loses = report.areas.some((a) => a.status === "fail" && (a.key === "read" || a.key === "format"));
  if (score >= 90 && !first) return { label: "Strong", line: "Easy to read, and it shows results.", tone: "good" };
  if (score >= 75) {
    return {
      label: "Good",
      line: loses ? "Mostly readable, but an ATS would miss something." : "Readable, with a few things to improve.",
      tone: "fair",
    };
  }
  if (score >= 60) {
    return {
      label: "Needs work",
      line: loses ? "Parts of this résumé may be misread or skipped." : "Readable, but it doesn't show enough results.",
      tone: "low",
    };
  }
  return {
    label: "At risk",
    line: loses
      ? "An ATS could lose important parts of this résumé."
      : first ? "It says too little about the work to judge it by." : "Readable, but it shows few results, or none.",
    tone: "low",
  };
}

/** A score's colour where there is only the number, on the same marks. */
export const scoreTone = (score: number): Band["tone"] => (score >= 90 ? "good" : score >= 75 ? "fair" : "low");

export const TONE_TEXT: Record<Band["tone"], string> = {
  good: "text-success",
  fair: "text-primary",
  low: "text-error",
};

/** An area's colour, by what was found in it: red only where something is
 * under Fix first, so it never disagrees with the lists beside it. */
export function areaTone(report: AtsReport, area: string): Band["tone"] {
  const status = report.areas.find((a) => a.key === area)?.status;
  return status === "fail" ? "low" : status === "warn" ? "fair" : "good";
}

export interface Fix extends AtsFinding {
  check: AtsCheckItem;
}

/** Every finding, what an ATS would lose first, in the checks' own order. */
export function fixes(report: AtsReport): { first: Fix[]; next: Fix[]; passed: AtsCheckItem[] } {
  const all = report.checks.flatMap((check) => check.findings.map((f) => ({ ...f, check })));
  return {
    first: all.filter((f) => f.level === "error"),
    next: all.filter((f) => f.level !== "error"),
    passed: report.checks.filter((c) => c.status === "pass"),
  };
}

/** "2 to fix first, 1 to improve"; "Nothing to fix." A locked report has the
 * counts and not the list. */
export function toFix({ counts: { first, next } }: AtsReport): string {
  const parts = [first && `${first} to fix first`, next && `${next} to improve`].filter(Boolean);
  return parts.length ? parts.join(", ") : "Nothing to fix.";
}

export const SCORE_NOTE = "KripaX's own score, from fixed rules. Employers don't see it, and no ATS gives one.";
