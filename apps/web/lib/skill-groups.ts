import type { ResumeContent } from "@career-copilot/types";

const PATH = /^skill_groups\.(\d+|other)\.skills$/;

/**
 * An edit to one printed skills line ("Tools: Power BI, SQL") — templates
 * carry data-field="skill_groups.1.skills" on it, or "skill_groups.other
 * .skills" on the last line of skills no group holds.
 *
 * `skills` is the list of what is claimed and the groups only lay it out
 * (apps/api services/pdf._skill_lines), so the line's skills are changed in
 * both. Null for any other path.
 */
export function writeSkillGroup(
  content: ResumeContent, path: string, value: string | string[],
): ResumeContent | null {
  const which = PATH.exec(path)?.[1];
  const groups = content.skill_groups;
  if (!which || !groups || !Array.isArray(value)) return null;
  const key = (s: string) => s.toLowerCase();
  const next = value.filter((s, i) => value.findIndex((t) => key(t) === key(s)) === i);
  const names = new Set(groups.map((g) => key(g.name)));
  const grouped = new Set(groups.flatMap((g) => g.skills.map(key)));
  const before = new Set(
    which === "other"
      ? content.skills.filter((s) => !grouped.has(key(s)) && !names.has(key(s))).map(key)
      : groups[Number(which)]?.skills.map(key),
  );
  // In the line's own place in the list, not at its end.
  const at = content.skills.findIndex((s) => before.has(key(s)));
  const typed = new Set(next.map(key));
  const kept = content.skills.filter((s) => !before.has(key(s)) && !typed.has(key(s)));
  const skillsBefore = at < 0 ? kept.length : kept.filter((s) => content.skills.indexOf(s) < at).length;
  return {
    ...content,
    skills: [...kept.slice(0, skillsBefore), ...next, ...kept.slice(skillsBefore)],
    skill_groups: groups.map((g, i) =>
      String(i) === which ? { ...g, skills: next } : { ...g, skills: g.skills.filter((s) => which !== "other" || !typed.has(key(s))) }),
  };
}
