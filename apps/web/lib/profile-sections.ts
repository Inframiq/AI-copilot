import type { ResumeContent } from "@career-copilot/types";
import { withoutRepeats } from "@/lib/duplicates";

/**
 * The résumé sections the Profile holds beyond contact, skills, experience,
 * projects, education and certifications. One list for the Profile page
 * (its "Add section" sheet), the Résumé Builder's editors and the mappings
 * between a profile and a résumé (lib/career-profile-client.ts), so a
 * section added to one is added to all of them — the guard test
 * (profile-sections.test.ts) fails otherwise.
 *
 * Summary isn't listed: the Profile always shows it.
 */
export const LINE_SECTIONS = ["coursework", "awards", "achievements", "leadership", "volunteer", "interests"] as const;
export type LineSection = (typeof LINE_SECTIONS)[number];

export const EXTRA_SECTIONS = ["objective", "languages", ...LINE_SECTIONS] as const;
export type ExtraSection = (typeof EXTRA_SECTIONS)[number];

/** Awards and achievements are two lists — a result at work isn't an award —
 * kept, edited and printed as one section. */
export const AWARD_SECTIONS = ["awards", "achievements"] as const;

/** The sections as they are laid out: one card each on the Profile, one
 * heading each in the Builder. */
export type CardSection = Exclude<ExtraSection, (typeof AWARD_SECTIONS)[number]> | "awards_achievements";

/** The lists a card edits. */
export function cardFields(card: CardSection): readonly ExtraSection[] {
  return card === "awards_achievements" ? AWARD_SECTIONS : [card];
}

/** `keys`, in their order, as the cards they are edited in. */
export function cardsFor(keys: readonly ExtraSection[]): CardSection[] {
  return [...new Set(keys.map((k): CardSection => (k === "awards" || k === "achievements" ? "awards_achievements" : k)))];
}

export const SECTION_INFO: Record<ExtraSection, { label: string; hint: string; placeholder: string; item: string }> = {
  objective: {
    item: "objective",
    label: "Objective",
    hint: "The role you're aiming for - useful for students and career changers.",
    placeholder: "Final-year CS student seeking a backend engineering internship…",
  },
  languages: {
    item: "language",
    label: "Languages",
    hint: "Languages you speak, and how well: Native, Fluent, B2.",
    placeholder: "e.g. Spanish",
  },
  coursework: {
    item: "course",
    label: "Coursework",
    hint: "Courses that matter for the roles you want: Data Structures, DBMS, Machine Learning.",
    placeholder: "Data Structures and Algorithms",
  },
  awards: {
    item: "award",
    label: "Awards",
    hint: "Prizes, scholarships and honours: Dean's List, a hackathon win.",
    placeholder: "Dean's List, 2024",
  },
  achievements: {
    item: "achievement",
    label: "Achievements",
    hint: "Results worth naming: ranks, scores, publications, milestones.",
    placeholder: "98.6 percentile, CAT 2024",
  },
  leadership: {
    item: "role",
    label: "Leadership",
    hint: "Clubs, class rep, team lead, event organiser.",
    placeholder: "President, Coding Club - ran weekly sessions for 60 students",
  },
  volunteer: {
    item: "role",
    label: "Volunteer",
    hint: "Unpaid work: NGOs, teaching, community drives.",
    placeholder: "Taught basic computing at a government school on weekends",
  },
  interests: {
    item: "interest",
    label: "Interests",
    hint: "Hobbies and interests: chess, trekking, open source.",
    placeholder: "Chess",
  },
};

/** What the database accepts (migrations 053 and 055) — the forms keep
 * inside it. The word counts are what a form lets a person type up to; the
 * character limits hold an uploaded résumé's longer text whole. */
export const PROFILE_LIMITS = {
  summaryWords: 100,
  summaryChars: 4000,
  objectiveWords: 50,
  objectiveChars: 2000,
  languages: 15,
  languageChars: 100,
  items: 20,
  itemChars: 300,
} as const;

export interface LanguageEntry {
  name: string;
  level: string;
}

/** The sections as the Profile stores them. */
export interface ProfileSections {
  summary: string | null;
  objective: string | null;
  languages: LanguageEntry[];
  coursework: string[];
  awards: string[];
  achievements: string[];
  leadership: string[];
  volunteer: string[];
  interests: string[];
}

export function emptyProfileSections(): ProfileSections {
  return {
    summary: null, objective: null, languages: [], coursework: [],
    awards: [], achievements: [], leadership: [], volunteer: [], interests: [],
  };
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** `value` cut to `max` words, from the end, so what was typed first stays. */
export function capWords(value: string, max: number): string {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length <= max ? value : words.slice(0, max).join(" ");
}

/** The note under an objective past its word cap (an uploaded résumé's,
 * shown whole and never cut). Advice, not a refusal: it saves as it is. */
export function wordCapNote(max: number): string {
  return `Longer than ${max} words. It saves as it is, but ${max} or fewer reads better on a résumé.`;
}

const countWords = (v?: string | null) => (v ?? "").trim().split(/\s+/).filter(Boolean).length;

/** The warning under a summary past PROFILE_LIMITS.summaryWords. Text typed,
 * pasted or uploaded past it is kept whole, never cut; it just can't be
 * saved until it fits (summaryCapError). */
export function summaryCapNote(count: number, toSave = false): string {
  const max = PROFILE_LIMITS.summaryWords;
  return `A professional summary holds up to ${max} words; this one has ${count}. Rephrase it with KripaX or edit it to ${max} or fewer${toSave ? " to save" : ""}.`;
}

/** Why a save is refused: the summary is past its word cap. The Profile's
 * Save and the Builder's autosave both refuse with this (2026-11-25, the
 * user's call: warn and stop at save, never drop the words). Null when it
 * fits. */
export function summaryCapError(summary?: string | null): string | null {
  const count = countWords(summary);
  if (count <= PROFILE_LIMITS.summaryWords) return null;
  return summaryCapNote(count, true);
}

/** What a word-capped box keeps when its text changes from `previous` to
 * `next`: up to `max` words as usual, and past that never more words than
 * were already there. Text that arrived longer (an uploaded résumé's
 * objective) is never cut by a keystroke and saves as it is (wordCapNote);
 * the person trims it themselves, and every edit that shortens it goes
 * through. The summary isn't capped this way: it takes any length and the
 * save waits for the trim (summaryCapError). */
export function capEdit(previous: string, next: string, max: number): string {
  const had = previous.trim().split(/\s+/).filter(Boolean).length;
  return capWords(next, Math.max(max, had));
}

/**
 * The sections in a shape the database accepts: blanks dropped, text
 * trimmed, and anything past a limit cut off. An uploaded résumé can hold
 * more than the Profile keeps; a save must never fail over it.
 */
export function fitProfileSections(s: Partial<ProfileSections>): ProfileSections {
  const L = PROFILE_LIMITS;
  // Blanks and repeats dropped (lib/duplicates), then the limits.
  const lines = (v: unknown) =>
    withoutRepeats((Array.isArray(v) ? v : []).map(text).filter(Boolean)).slice(0, L.items).map((t) => t.slice(0, L.itemChars));
  return {
    summary: text(s.summary).slice(0, L.summaryChars) || null,
    objective: text(s.objective).slice(0, L.objectiveChars) || null,
    languages: withoutRepeats(
      (Array.isArray(s.languages) ? s.languages : [])
        .map((l) => ({ name: text(l?.name).slice(0, L.languageChars), level: text(l?.level).slice(0, L.languageChars) }))
        .filter((l) => l.name),
      (l) => l.name,
    ).slice(0, L.languages),
    coursework: lines(s.coursework),
    awards: lines(s.awards),
    achievements: lines(s.achievements),
    leadership: lines(s.leadership),
    volunteer: lines(s.volunteer),
    interests: lines(s.interests),
  };
}

/** A résumé's sections as the Profile keeps them (an upload filling the
 * Profile). */
export function resumeSectionsToProfile(c: ResumeContent): ProfileSections {
  return fitProfileSections({
    summary: c.summary ?? null,
    objective: c.objective ?? null,
    languages: (c.languages ?? []).map((l) => ({ name: l?.name ?? "", level: l?.level ?? "" })),
    coursework: c.coursework,
    awards: c.awards,
    achievements: c.achievements,
    leadership: c.leadership,
    volunteer: c.volunteer,
    interests: c.interests,
  });
}

/** The Profile's sections as a résumé carries them (a résumé started from
 * the Profile). Empty ones are left off. */
export function profileSectionsToResume(s: Partial<ProfileSections>): Partial<ResumeContent> {
  const fit = fitProfileSections(s);
  const out: Partial<ResumeContent> = {};
  if (fit.summary) out.summary = fit.summary;
  if (fit.objective) out.objective = fit.objective;
  if (fit.languages.length) out.languages = fit.languages;
  for (const key of LINE_SECTIONS) if (fit[key].length) out[key] = fit[key];
  return out;
}

/** Whether a section has anything in it — the Profile shows those. */
export function sectionHasContent(s: Partial<ProfileSections>, key: ExtraSection | "summary"): boolean {
  const v = s[key];
  if (key === "objective" || key === "summary") return !!text(v);
  return Array.isArray(v) && v.length > 0;
}
