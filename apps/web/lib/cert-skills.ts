// Skills named in a certification's topics ("eJPTv2 - INE Security (Jul
// 2026): Nmap, Linux"), for the Profile to offer under Skills. Only names the
// app's skill list knows, so a course topic ("Web & Network Attacks") is
// never offered as a skill, and none that Skills already has in any
// spelling. Nothing is added without a tap; no model, no credits.

import { fold } from "@/lib/suggest";
import { canonicalFor } from "@/lib/suggest/client";

// Commas and semicolons, except inside brackets.
const BETWEEN = /[;,](?![^()]*\))/;
const JOIN = /\s+(?:and|&)\s+/i;
// "SIEM tools", "Linux basics": the words around the skill's own name.
const TRAILING = /\s+(?:tools?|basics|fundamentals|concepts|essentials)$/i;

/** Aliases the list uses as typing hints, that name a wider or narrower
 * skill ("Unix" for Linux): offered as printed, never as the list's name.
 * The API's _NOT_THE_SAME (skill_identity.py); a test keeps them equal. */
export const HINTS = new Set([
  "shell", "shell scripting", "redux toolkit", "next", "asp.net core", ".net core", "firestore",
  "unix", "data structures", "algorithms", "pyspark", "tableau desktop", "oracle fusion",
  "reconciliation", "reconciliations", "reconciling", "lean six sigma", "hiring", "infosec",
  "networking", "cisco", "app development",
]);

/** The topics printed after a certification's colon. */
export function certTopics(certifications: readonly string[]): string[] {
  return certifications.flatMap((text) => {
    const at = text.search(/:\s/);
    if (at < 0) return [];
    return text.slice(at + 1).split(BETWEEN).map((t) => t.trim().replace(/\.$/, "")).filter(Boolean);
  });
}

async function known(topic: string): Promise<string | null> {
  const name = await canonicalFor("skill", topic).catch(() => null);
  return name && HINTS.has(topic.toLowerCase()) ? topic : name;
}

/** The skills the topics name that `skills` doesn't have, each once, in
 * printed order. */
export async function skillsInCertifications(certifications: readonly string[], skills: readonly string[]): Promise<string[]> {
  const topics = certTopics(certifications);
  if (topics.length === 0) return [];
  const key = async (s: string) => fold((await canonicalFor("skill", s).catch(() => null)) ?? s);
  const seen = new Set(await Promise.all(skills.map(key)));
  const out: string[] = [];
  for (const topic of topics) {
    const whole = (await known(topic)) ?? (await known(topic.replace(TRAILING, "")));
    let names = whole ? [whole] : [];
    if (!whole && JOIN.test(topic)) {
      // "Python and SQL" is two; "R & D" isn't one of them.
      const parts = await Promise.all(topic.split(JOIN).map(known));
      if (parts.every((p) => p !== null)) names = parts as string[];
    }
    for (const name of names) {
      const k = await key(name);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(name);
    }
  }
  return out;
}

const DISMISSED = "kripax.cert-skills-dismissed";

/** Skills waved away before, on this device. */
export function dismissedSkills(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function dismissSkills(skills: readonly string[]): void {
  try {
    localStorage.setItem(DISMISSED, JSON.stringify([...new Set([...dismissedSkills(), ...skills.map(fold)])].slice(-200)));
  } catch {
    // Storage off: the offer simply comes back next visit.
  }
}
