// A skill that is one half of another the list also has: "Critical
// Thinking" beside "Critical Thinking and Problem-Solving". Not a repeat
// (lib/skill-identity), so never removed for the user - the editors offer
// it (the user, 2026-12-08). Only a joined name counts: "SQL" in "Spark SQL"
// or "PL/SQL" is another skill, and is never flagged.

import { skillKey } from "@/lib/skill-identity";

export interface SkillOverlap {
  /** The skill already said by `whole`. */
  part: string;
  whole: string;
}

// " and ", " & ", " / " and commas join two skills; "/" without spaces is a
// name's own ("PL/SQL", "CI/CD").
const JOIN = /\s+(?:and|&|\/)\s+|\s*,\s*/i;

export function overlaps(skills: readonly string[]): SkillOverlap[] {
  const out: SkillOverlap[] = [];
  const seen = new Set<string>();
  for (const whole of skills) {
    const parts = whole.split(JOIN).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const keys = new Set(parts.map(skillKey));
    for (const part of skills) {
      if (part === whole || !keys.has(skillKey(part)) || seen.has(part)) continue;
      seen.add(part);
      out.push({ part, whole });
    }
  }
  return out;
}

const KEPT = "kripax.skill-overlap-kept";
const pairKey = (o: SkillOverlap) => `${skillKey(o.part)}|${skillKey(o.whole)}`;

/** Pairs the user chose to keep, on this device. */
export function keptPairs(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEPT) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function keepPair(o: SkillOverlap): void {
  try {
    const kept = keptPairs();
    kept.add(pairKey(o));
    localStorage.setItem(KEPT, JSON.stringify([...kept].slice(-200)));
  } catch {
    // Storage off: the note simply comes back next visit.
  }
}

export const isKept = (o: SkillOverlap, kept: Set<string>) => kept.has(pairKey(o));
