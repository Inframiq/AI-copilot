// The least a résumé needs before the Builder hands it on (the user's rule,
// 2026-12-08): skipping every section produced a résumé of just the header.
// Required: a name and email, a summary, a few skills, and one job, project
// or education entry (freshers have education, others a job; a project the
// résumé already has counts too). Everything in
// Extras - achievements, certifications, languages and the rest - stays
// optional. Pure, so the rule is tested directly.

import type { ResumeContent } from "@career-copilot/types";
import type { SectionId } from "@/lib/section-completeness";

export const MIN_SKILLS = 3;

export interface MinimumGap {
  /** The Builder section that holds it, to jump to. */
  section: SectionId;
  /** What to add, shown as-is. */
  label: string;
}

const filled = (v: unknown) => typeof v === "string" && v.trim().length > 0;

export function missingForResume(content: ResumeContent | null | undefined): MinimumGap[] {
  const c = content;
  const gaps: MinimumGap[] = [];
  if (!filled(c?.contact?.name) || !filled(c?.contact?.email)) {
    gaps.push({ section: "contact", label: "Name and email" });
  }
  if (!filled(c?.summary)) {
    gaps.push({ section: "summary", label: "A professional summary" });
  }
  if ((c?.skills ?? []).filter(filled).length < MIN_SKILLS) {
    gaps.push({ section: "skills", label: `At least ${MIN_SKILLS} skills` });
  }
  const hasJob = (c?.experience ?? []).some((j) => filled(j.title) || filled(j.company));
  const hasProject = (c?.projects ?? []).some((p) => filled(p.name));
  const hasEducation = (c?.education ?? []).some((e) => filled(e.institution) || filled(e.degree));
  if (!hasJob && !hasProject && !hasEducation) {
    gaps.push({ section: "experience", label: "A job or an education entry" });
  }
  return gaps;
}

/** Anything at all below the header. Export refuses a résumé without it:
 * looser than missingForResume on purpose, so a résumé saved before the
 * Builder's minimum (an older upload with no summary, say) still exports. */
export function hasBody(content: ResumeContent | null | undefined): boolean {
  const c = content;
  if (!c) return false;
  if (filled(c.summary) || filled(c.objective)) return true;
  if ((c.skills ?? []).some(filled)) return true;
  if ((c.experience ?? []).some((j) => filled(j.title) || filled(j.company) || (j.bullets ?? []).some(filled))) return true;
  if ((c.education ?? []).some((e) => filled(e.institution) || filled(e.degree))) return true;
  if ((c.projects ?? []).some((p) => filled(p.name))) return true;
  const lists = c as unknown as Record<string, unknown>;
  return Object.values(lists).some(
    (v) => Array.isArray(v) && v.some((x) => filled(x) || (typeof x === "object" && x !== null && Object.values(x).some(filled))),
  );
}
