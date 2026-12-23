// Skills a certification names, for the Profile to offer under Skills: in
// the topics after its colon ("eJPTv2 - INE Security: Nmap, Linux"), in
// brackets, in a sentence, or in its own name ("Docker Essentials - IBM").
// Only names the app's skill list knows, so a course topic ("Web & Network
// Attacks") is never offered as a skill; not who issued it; and none that
// Skills already has in any spelling. Nothing is added without a tap; no
// model, no credits.

import { canonicalName, fold, loadSuggestions, type SuggestIndex } from "@/lib/suggest";

// Commas and semicolons, except inside brackets.
const BETWEEN = /[;,](?![^()]*\))/;
const JOIN = /\s+(?:and|&)\s+/i;
// "SIEM tools", "Linux basics": the words around the skill's own name.
const TRAILING = /\s+(?:tools?|basics|fundamentals|concepts|essentials)$/i;
// What sets a certification's name apart from who issued it.
const PARTS = /\s+[-–—|•·]\s+/;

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

/** Everyday words, and short forms with other meanings ("9 PM", "V SEM"),
 * that the list also knows as skills: never read out of running text. A
 * topic that is only the word still counts. */
const EVERYDAY = new Set([
  "next", "express", "rest", "spring", "node", "lambda", "shell", "word", "sheets", "oops", "stats", "budget",
  "budgets", "inventory", "tax", "hiring", "cisco", "cv", "pm", "sem", "ar", "rn", "bd", "dl", "tf", "ts", "xd",
]);
/** Skills that are also words or letters: read out of running text only
 * where it lists them or says what they are ("Introduction to R"). */
const UNSURE = new Set([
  "c", "r", "go", "swift", "rust", "ruby", "dart", "julia", "scala", "assembly", "bootstrap", "sketch", "unity",
  "unreal", "helm", "jest", "mocha", "cypress", "hydra", "snort", "flask", "spark", "torch", "rails", "blender",
  "tally", "ros", "rag",
]);
const SAYS_SO_BEFORE = /(?:\b(?:in|using|with|learn(?:ed|t)?|introduction to|intro to)|^|[,;/(]|\b(?:and|or)|&)\s*$/i;
const SAYS_SO_AFTER = /^\s*(?:$|[,;/).]|programming\b|language\b|framework\b|basics\b|fundamentals\b|essentials\b|developer\b|development\b|for\b|(?:and|or)\b|&(?!\s*D\b))/i;

/** Companies that issue certifications and are skills too. */
const COMPANIES = new Set([
  "aws", "amazon web services", "amazon web services aws", "google cloud", "google cloud platform", "microsoft azure",
  "cisco", "salesforce", "hubspot", "servicenow", "databricks", "snowflake", "sap", "mongodb", "docker", "github",
  "gitlab", "tableau", "unity", "canva", "figma", "postman", "splunk", "zoho", "workday", "tally", "quickbooks",
]);
const SCHOOL = /^\s*(?:(?:networking|training|skills?)\s+)?(?:academy|university|educate|institute|foundation|trailhead|skill ?builder|skills boost)\b/i;
/** "Python Institute", "Networking Academy", "Linux Foundation": the name of
 * an issuer, whatever skill it holds. "SQL Foundation" is a course. */
const NAMES_A_SCHOOL = /^\s+(?:academy|university|institute)\b/i;
const ISSUED_BY = /\b(?:by|from|via|at)\s+$/i;

/** The longest skill name in the list, in words. */
const LONGEST = 6;

type Lookup = (text: string) => string | null;

const fullNames = new WeakMap<SuggestIndex, Map<string, string>>();

/** The list's name for a text. "Natural Language Processing" is
 * "Natural Language Processing (NLP)" too. */
function lookupIn(index: SuggestIndex): Lookup {
  let full = fullNames.get(index);
  if (!full) {
    full = new Map();
    for (const { name } of index.entries) {
      const at = name.lastIndexOf(" (");
      if (at > 0) full.set(fold(name.slice(0, at)), name);
    }
    fullNames.set(index, full);
  }
  const names = full;
  return (text) => canonicalName(index, text) ?? names.get(fold(text)) ?? null;
}

/** The skill a text is, as it's offered. */
function known(text: string, lookup: Lookup): string | null {
  const name = lookup(text);
  return name && HINTS.has(text.toLowerCase()) ? text : name;
}

/** The skills running text names, longest name first: "Learned Tableau, R
 * and SQL for data analysis". */
function skillsInText(text: string, lookup: Lookup): string[] {
  const words = [...text.matchAll(/\.?[\p{L}\p{N}][\p{L}\p{N}+#.']*/gu)].map((m) => {
    const word = m[0].replace(/[.']+$/, "");
    return { from: m.index, to: m.index + word.length };
  });
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(LONGEST, words.length - i); n > 0; n--) {
      const { from } = words[i];
      const { to } = words[i + n - 1];
      const phrase = text.slice(from, to);
      // One name never runs over a comma, a bracket or a dash with spaces.
      if (/[,;:()|]|\s[-–—]\s/.test(phrase)) continue;
      const name = known(phrase, lookup) ?? (phrase.includes("&") ? known(phrase.replace(/\s*&\s*/g, " and "), lookup) : null);
      if (!name) continue;
      const key = fold(phrase);
      const before = text.slice(0, from);
      const after = text.slice(to);
      const issuer = NAMES_A_SCHOOL.test(after) || (key === "linux" && /^\s+foundation\b/i.test(after))
        || (COMPANIES.has(key) && (ISSUED_BY.test(before) || SCHOOL.test(after)));
      const unsure = UNSURE.has(key) && !(/^\p{Lu}/u.test(phrase) && SAYS_SO_BEFORE.test(before) && SAYS_SO_AFTER.test(after));
      if (!issuer && !unsure && !EVERYDAY.has(key)) out.push(name);
      i += n - 1;
      break;
    }
  }
  return out;
}

/** The skills in one topic, or one part of a certification's name. */
function skillsInPart(part: string, lookup: Lookup): string[] {
  const whole = known(part, lookup) ?? known(part.replace(TRAILING, ""), lookup);
  if (whole) return [whole];
  if (JOIN.test(part)) {
    // "Python and SQL" is two; "R & D" isn't one of them.
    const names = part.split(JOIN).map((p) => known(p, lookup));
    if (names.every((p) => p !== null)) return names as string[];
  }
  return skillsInText(part, lookup);
}

/** The skills a certification's name gives, before any topics: not who
 * issued it ("... - AWS", "... (Google Cloud, 2024)"). */
function skillsInName(name: string, lookup: Lookup): string[] {
  return name.split(PARTS).flatMap((part, i) => {
    const found: string[] = [];
    const outside = part.replace(/\(([^()]*)\)/g, (_, inside: string) => {
      const items = inside.split(/[;,]/).map((t) => t.trim()).filter((t) => t && !/\d{4}$/.test(t));
      if (!(items.length === 1 && COMPANIES.has(fold(items[0])))) found.push(...items.flatMap((t) => skillsInPart(t, lookup)));
      return " ";
    }).trim();
    const pieces = outside.split(",").map((t) => t.trim()).filter(Boolean);
    const last = pieces.length === 2 && COMPANIES.has(fold(pieces[1])) ? pieces[0] : outside;
    if (i > 0 && COMPANIES.has(fold(last))) return found;
    return [...skillsInPart(last, lookup), ...found];
  });
}

/** The skills the certifications name that `skills` doesn't have, each
 * once, in printed order. */
export async function skillsInCertifications(certifications: readonly string[], skills: readonly string[]): Promise<string[]> {
  if (!certifications.some((c) => c.trim())) return [];
  const lookup = lookupIn(await loadSuggestions("skill"));
  const key = (s: string) => fold(lookup(s) ?? s);
  const seen = new Set(skills.map(key));
  const out: string[] = [];
  for (const text of certifications) {
    const at = text.search(/:\s/);
    const names = [
      ...skillsInName(at < 0 ? text : text.slice(0, at), lookup),
      ...certTopics([text]).flatMap((topic) => skillsInPart(topic, lookup)),
    ];
    for (const name of names) {
      const k = key(name);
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
