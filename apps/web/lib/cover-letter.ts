"use client";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { PRICING } from "@/lib/pricing";
import { subscriptionQuery } from "@/lib/reveal";
import type { JDDetails, Subscription } from "@career-copilot/types";

/** How a letter is worded. The writer has three ways (its own cut-offs are
 * 30 and 70), so three are offered: a slider of 21 stops charged for a new
 * letter that came back written the same way. */
export const WORDINGS = [
  { level: 20, label: "Natural" },
  { level: 50, label: "Balanced" },
  { level: 80, label: "ATS Max" },
] as const;

/** The one of the three a stored level is. */
export function wordingOf(level: number): number {
  return level < 30 ? 20 : level > 70 ? 80 : 50;
}

/** "Jane-Doe-Cover-Letter.pdf", named as résumés are (lib/download). */
export function letterFileName(name: string | null | undefined): string {
  const words = (name ?? "").replace(/[^\p{L}\p{N}\s-]+/gu, "").split(/[\s-]+/).filter(Boolean);
  return words.length ? `${words.join("-")}-Cover-Letter.pdf` : "Cover-Letter.pdf";
}

/** The name as every PDF prints it: the API's name_case (services/pdf.py). */
export function printedName(name: string): string {
  let text = name.trim().split(/\s+/).join(" ");
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  if (letters.length > 0 && letters.every((c) => c === c.toUpperCase() && c !== c.toLowerCase())) {
    text = text
      .split(" ")
      .map((w) => ([...w].filter((c) => /\p{L}/u.test(c)).length >= 3 ? w.toLowerCase() : w))
      .join(" ");
  }
  return text.replace(/(^|[\s\-'’.])(\p{L})/gu, (_, before: string, first: string) => before + first.toUpperCase());
}

export type LetterSource = { id: string; title: string | null; kind: "tailored" | "job" | "master" };

/** The résumé a job's letter is written from, never a choice of its own (a
 * job and a résumé that don't belong together could be picked): the one
 * saved for the job, else the one last worked on for it, else the master. */
export function letterSource(
  details: JDDetails | undefined,
  masterId: string | null | undefined,
  titleOf: (id: string) => string | null,
): LetterSource | null {
  if (details?.resume_id) {
    return {
      id: details.resume_id,
      title: titleOf(details.resume_id) ?? details.resume_title,
      kind: details.resume_saved ? "tailored" : "job",
    };
  }
  return masterId ? { id: masterId, title: titleOf(masterId), kind: "master" } : null;
}

// ── The letter not saved yet ────────────────────────────────────────────────
// The server lists saved letters only, so a letter whose page was left before
// it was saved (or finished) could not be found again, though its credits
// were spent. Its id is kept in this browser until it is saved or deleted;
// the server itself clears an unsaved letter after a day.

const DRAFT_KEY = "kripax-letter-draft";

export function unsavedLetter(): string | null {
  try { return localStorage.getItem(DRAFT_KEY); } catch { return null; }
}

function remember(id: string): void {
  try { localStorage.setItem(DRAFT_KEY, id); } catch { /* only harder to find again */ }
}

/** Saved, deleted or gone. Another letter's id is left alone. */
export function forgetUnsavedLetter(id: string): void {
  try {
    if (localStorage.getItem(DRAFT_KEY) === id) localStorage.removeItem(DRAFT_KEY);
  } catch { /* nothing kept */ }
}

/** What one letter costs, shown before every click that writes one. */
export function useLetterCost(): string {
  const { data } = useQuery<Subscription>(subscriptionQuery);
  const cost = data?.costs?.cover_letter ?? PRICING.costs.coverLetter;
  return `${cost} credit${cost === 1 ? "" : "s"}`;
}

/** Starts a letter, from anywhere one can be started. One at a time however
 * often the button is pressed; `write` gives the new letter's id, or null
 * with `error` saying why. `writing` stays on after a start, while its page
 * opens. */
export function useWriteLetter() {
  const queryClient = useQueryClient();
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function write(letter: {
    resumeId: string;
    jdId: string;
    level?: number;
    sessionId?: string | null;
  }): Promise<string | null> {
    if (started.current) return null;
    started.current = true;
    setWriting(true);
    setError(null);
    try {
      const { cover_letter_id } = await apiClient.generateCoverLetter(
        letter.resumeId, letter.jdId, letter.level ?? 50, letter.sessionId ?? undefined,
      );
      remember(cover_letter_id);
      // Writing a letter spends credits: keep the meter honest.
      void queryClient.invalidateQueries({ queryKey: subscriptionQuery.queryKey });
      return cover_letter_id;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "The letter couldn't be started. Try again.");
      setWriting(false);
      return null;
    } finally {
      started.current = false;
    }
  }

  return { write, writing, error };
}
