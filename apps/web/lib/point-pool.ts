import type { ResumeContent } from "@career-copilot/types";
import type { AtsFix } from "@/lib/api-client";
import { plainText } from "@/lib/plain-text";
import { isBlankText } from "@/lib/field-path";

/**
 * The Studio's "Choose points": for one job or project on the résumé, every
 * point that could stand there — the ones on it now, the candidate's other
 * points for the same job or project (their profile, and the résumé they
 * tailored from, which holds the original of every reworded point), and the
 * AI-written points that job's tailoring run suggested and were left off.
 * Section by section: a point never crosses to another job or project.
 */

/** Points a section can hold (apps/api resume_spec HARD_LIMITS max). */
export const MAX_ROLE_POINTS = 7;
export const MAX_PROJECT_POINTS = 4;

/** "experience.1", "experience.1.projects.0" or "projects.2". */
const SECTION = /^(experience|projects)\.(\d+)(?:\.projects\.(\d+))?$/;

interface Named {
  company?: string;
  title?: string;
  name?: string;
  bullets?: string[];
  projects?: Named[];
}

export interface Section {
  kind: "role" | "project";
  /** "Engineer · Acme" or the project's name. */
  label: string;
  bullets: string[];
  max: number;
}

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const same = (a: string, b: string) => norm(plainText(a)) === norm(plainText(b));

function parse(path: string) {
  const m = SECTION.exec(path);
  if (!m) return null;
  return { list: m[1] as "experience" | "projects", idx: Number(m[2]), sub: m[3] === undefined ? undefined : Number(m[3]) };
}

function entryAt(content: ResumeContent | null | undefined, path: string): { entry: Named; parent?: Named } | null {
  const p = parse(path);
  if (!p || !content) return null;
  const top = (content[p.list] as Named[] | undefined)?.[p.idx];
  if (!top) return null;
  if (p.sub === undefined) return { entry: top };
  const entry = top.projects?.[p.sub];
  return entry ? { entry, parent: top } : null;
}

/** The section at `path` on the résumé, or null for anything else. */
export function sectionAt(content: ResumeContent | null | undefined, path: string): Section | null {
  const p = parse(path);
  const at = entryAt(content, path);
  if (!p || !at) return null;
  const role = p.list === "experience" && p.sub === undefined;
  return {
    kind: role ? "role" : "project",
    label: role
      ? [at.entry.title, at.entry.company].filter((s) => norm(s)).join(" · ") || "This job"
      : at.entry.name?.trim() || "This project",
    bullets: (at.entry.bullets ?? []).filter((b) => !isBlankText(b)),
    max: role ? MAX_ROLE_POINTS : MAX_PROJECT_POINTS,
  };
}

const sameRole = (a: Named, b: Named) =>
  norm(a.company) !== "" && norm(a.company) === norm(b.company) && norm(a.title) === norm(b.title);
const sameProject = (a: Named, b: Named) => norm(a.name) !== "" && norm(a.name) === norm(b.name);

/** The same job or project in another copy (the profile, the source résumé,
 * the run's tailored copy): a job by company and role, a project by name,
 * a job's project by both. Where it sits there doesn't matter. */
function matching(other: ResumeContent | null | undefined, content: ResumeContent, path: string): Named | null {
  const p = parse(path);
  const at = entryAt(content, path);
  if (!p || !at || !other) return null;
  if (p.list === "projects") return (other.projects as Named[] | undefined)?.find((e) => sameProject(e, at.entry)) ?? null;
  const roles = (other.experience as Named[] | undefined) ?? [];
  if (!at.parent) return roles.find((e) => sameRole(e, at.entry)) ?? null;
  const parent = roles.find((e) => sameRole(e, at.parent!));
  return parent?.projects?.find((e) => sameProject(e, at.entry)) ?? null;
}

export interface OwnPoint {
  text: string;
  from: "profile" | "original";
}

export interface PointPool {
  section: Section;
  /** On the résumé now, in its order. */
  onResume: string[];
  /** The candidate's own points for this section, not on the résumé. */
  yours: OwnPoint[];
  /** AI-written points the job's run suggested for this role, not on it. */
  ai: AtsFix[];
}

/** Every point that could stand in the section at `path`; repeats dropped
 * (compared as keyboard text). Null when `path` isn't a job or project. */
export function pointPool(
  content: ResumeContent,
  path: string,
  sources: {
    profile?: ResumeContent | null;
    original?: ResumeContent | null;
    run?: { tailored_content?: ResumeContent | null; ats_fixes?: AtsFix[] } | null;
  },
): PointPool | null {
  const section = sectionAt(content, path);
  if (!section) return null;
  const seen: string[] = [...section.bullets];
  const fresh = (text: string) => {
    if (isBlankText(text) || seen.some((s) => same(s, text))) return false;
    seen.push(text);
    return true;
  };
  const yours: OwnPoint[] = [];
  for (const [from, copy] of [["profile", sources.profile], ["original", sources.original]] as const) {
    for (const text of matching(copy, content, path)?.bullets ?? []) {
      if (fresh(text)) yours.push({ text, from });
    }
  }
  // A run's AI bullets name the role by its place in that run's résumé,
  // which may not be where it sits now: the role is matched by name.
  const ai: AtsFix[] = [];
  const p = parse(path);
  const runRoles = (sources.run?.tailored_content?.experience as Named[] | undefined) ?? [];
  const here = entryAt(content, path)?.entry;
  if (p?.list === "experience" && p.sub === undefined && here) {
    for (const fix of sources.run?.ats_fixes ?? []) {
      if (fix.type !== "bullet") continue;
      const role = runRoles[fix.experience_index ?? 0];
      if (role && sameRole(role, here) && fresh(fix.text)) ai.push(fix);
    }
  }
  return { section, onResume: section.bullets, yours, ai };
}

/** The résumé with the section at `path` holding `chosen`: the points kept
 * stay where they are, a new point takes the place of one taken off (in
 * order), and any more go after them. */
export function withChosenPoints(content: ResumeContent, path: string, chosen: string[]): ResumeContent {
  const p = parse(path);
  const at = entryAt(content, path);
  if (!p || !at) return content;
  const current = (at.entry.bullets ?? []).filter((b) => !isBlankText(b));
  const added = chosen.filter((c) => !current.includes(c));
  const bullets: string[] = [];
  for (const b of current) {
    if (chosen.includes(b)) bullets.push(b);
    else if (added.length) bullets.push(added.shift()!);
  }
  bullets.push(...added);
  const list = [...((content[p.list] as Named[] | undefined) ?? [])];
  if (p.sub === undefined) {
    list[p.idx] = { ...list[p.idx], bullets };
  } else {
    const projects = [...(list[p.idx].projects ?? [])];
    projects[p.sub] = { ...projects[p.sub], bullets };
    list[p.idx] = { ...list[p.idx], projects };
  }
  return { ...content, [p.list]: list } as ResumeContent;
}
