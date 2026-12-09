import type { ResumeContent } from "@career-copilot/types";
import type { AtsFix } from "@/lib/api-client";
import { MAX_MERGED_SKILLS } from "@/stores/tailoring-store";

type Decision = "accept" | "reject";

const IMPORTANCE_RANK: Record<AtsFix["importance"], number> = { high: 0, medium: 1, low: 2 };

/** A skill the review offers to add, as the Skills card lists it. */
export interface SkillCandidate {
  name: string;
  /** Its decision key: `fix:<id>` or `skill_add:<name>`. */
  key: string;
  fix: AtsFix | null;
  /** The JD match gain shown on the chip, held while skills are picked. */
  delta: number;
  /** What adding it would do now, given everything selected. */
  live: number;
}

/**
 * Every skill to add, best JD match gain first: the run's skill fixes, then
 * its plain suggestions (no estimate). Nothing already on the résumé, and
 * each name once. The Skills card and Auto-select both read this list.
 */
export function skillCandidates({
  originalSkills,
  suggestedSkills,
  skillFixes,
  liveDeltas,
  shownDeltas,
}: {
  originalSkills: string[];
  suggestedSkills: string[];
  skillFixes: AtsFix[];
  liveDeltas?: Record<string, number>;
  shownDeltas?: Record<string, number>;
}): SkillCandidate[] {
  const shown = (f: AtsFix) => shownDeltas?.[f.id] ?? f.score_delta;
  const live = (f: AtsFix) => liveDeltas?.[f.id] ?? shown(f);
  const onResume = new Set(originalSkills.map((k) => k.trim().toLowerCase()));
  const offered = new Set<string>();
  const unseen = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!key || onResume.has(key) || offered.has(key)) return false;
    offered.add(key);
    return true;
  };
  return [
    ...[...skillFixes]
      .sort(
        (a, b) =>
          shown(b) - shown(a) ||
          IMPORTANCE_RANK[a.importance] - IMPORTANCE_RANK[b.importance] ||
          Number(b.default_accept) - Number(a.default_accept) ||
          a.text.localeCompare(b.text),
      )
      .filter((f) => unseen(f.text))
      .map((f) => ({ name: f.text, key: `fix:${f.id}`, fix: f as AtsFix | null, delta: shown(f), live: live(f) })),
    ...suggestedSkills
      .filter(unseen)
      .map((k) => ({ name: k, key: `skill_add:${k}`, fix: null as AtsFix | null, delta: 0, live: 0 })),
  ];
}

function words(text: string): string[] {
  const plain = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ");
  return plain.match(/[a-z0-9+#]+/g) ?? [];
}

/** Every word of the résumé a reader sees, skills list and contact aside. */
export function resumeText(content: ResumeContent | null | undefined): string {
  const out: string[] = [];
  const walk = (v: unknown, key = "") => {
    if (key === "skills" || key === "contact") return;
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(content);
  return out.join("\n");
}

/**
 * Whether the résumé's text shows this skill: its words, whole and in
 * order ("Node.js" in "built on Node.js", "REST API" in "REST APIs"). A
 * one- or two-letter skill ("Go", "R", "C") must appear as written, in its
 * own case, so "go to market" is not Go.
 */
export function shownInText(skill: string, text: string): boolean {
  const name = skill.replace(/\s*\([^()]*\)\s*$/, "").trim();
  if (!name) return false;
  if (name.replace(/[^A-Za-z0-9+#]/g, "").length <= 2) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // "R&D" is not R, nor "C++" C.
    return new RegExp(`(^|[^A-Za-z0-9&])${esc}(?![A-Za-z0-9+#&])`).test(text);
  }
  const want = words(name);
  const have = words(text);
  if (!want.length) return false;
  const same = (h: string, w: string, last: boolean) =>
    h === w || (last && (h === `${w}s` || h === `${w}es`));
  for (let i = 0; i + want.length <= have.length; i++) {
    if (want.every((w, j) => same(have[i + j], w, j === want.length - 1))) return true;
  }
  return false;
}

/**
 * Auto-select's skills (the user, 2026-12-09: one Auto-select takes the
 * best points and the best skills; option A: only skills the résumé backs).
 * Within MAX_MERGED_SKILLS, in this order:
 *
 *   1. the résumé's skills the job asks for;
 *   2. skills to add the résumé backs, biggest JD match gain first. Backed:
 *      the run vouched for it (default_accept: evidenced by the résumé, or
 *      a priority pick), or the résumé as these picks make it shows it
 *      (`text`, read again after the points are chosen), or the user
 *      already ticked it. A skill that gains nothing is left off;
 *   3. skills the user ticked that gain nothing: their call, kept;
 *   4. the résumé's other skills.
 *
 * A skill nothing backs stays off: it waits for the user's own tick, as an
 * unconfirmed AI-written point does.
 */
export function autoSelectSkillDecisions({
  original,
  matched,
  candidates,
  decisions,
  text,
  cap = MAX_MERGED_SKILLS,
}: {
  original: string[];
  matched: string[];
  candidates: SkillCandidate[];
  /** The review's decisions before this click: what the user ticked. */
  decisions: Record<string, string>;
  /** The résumé's text as the chosen points make it (resumeText). */
  text: string;
  cap?: number;
}): Record<string, Decision> {
  const isMatched = new Set(matched.map((m) => m.toLowerCase()));
  const ticked = (c: SkillCandidate) => decisions[c.key] === "accept";
  const backed = (c: SkillCandidate) => !!c.fix?.default_accept || ticked(c) || shownInText(c.name, text);
  const gaining = candidates.filter((c) => c.live > 0 && backed(c)).sort((a, b) => b.live - a.live);
  const order = [
    ...original.filter((s) => isMatched.has(s.toLowerCase())).map((s) => `skill_keep:${s}`),
    ...gaining.map((c) => c.key),
    ...candidates.filter((c) => c.live <= 0 && ticked(c)).map((c) => c.key),
    ...original.filter((s) => !isMatched.has(s.toLowerCase())).map((s) => `skill_keep:${s}`),
  ];
  const chosen = new Set(order.slice(0, cap));
  const out: Record<string, Decision> = {};
  for (const s of original) out[`skill_keep:${s}`] = chosen.has(`skill_keep:${s}`) ? "accept" : "reject";
  for (const c of candidates) out[c.key] = chosen.has(c.key) ? "accept" : "reject";
  return out;
}
