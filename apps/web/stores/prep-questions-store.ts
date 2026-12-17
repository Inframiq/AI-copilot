import { useEffect } from "react";
import { create } from "zustand";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { lostReply, pollUntil } from "@/lib/lost-reply";
import type { JDDetails, JobDescription, PrepQuestionWithJdOut } from "@career-copilot/types";

/**
 * Interview prep questions being made right now, by JD.
 *
 * A tailored résumé saved to its JD is what they are made from. After Save
 * to JD or Export the Studio asks whether to make them (they cost credits);
 * a yes starts the request and nobody awaits it, so the user can carry on.
 * Held here, outside any page, so it survives navigation —
 * the JD page and the Interview Center read it to say "preparing", and every
 * list of questions is refreshed the moment the request comes back. Before,
 * a server background task did this out of sight, and the lists stayed empty
 * until something happened to fetch them again.
 *
 * A set takes up to a minute. One started before a refresh, or in another
 * tab, is picked up from the server (useWatchPrepQuestions), and a reply
 * lost on the way is looked into rather than reported as a failure: the set
 * was usually made, and asking again would have paid for another.
 */
interface PrepQuestionsState {
  /** jdId → the JD's title, for "Preparing questions for …". */
  pending: Record<string, string>;
  /** jdId → why the last attempt failed. */
  errors: Record<string, string>;
  /** A JD whose saved résumé could get a question set: the Studio asks
   * (components/interview/PrepQuestionsOffer.tsx). A set costs credits, so
   * saving or exporting no longer makes one unasked. */
  offer: PrepQuestionsOfferTarget | null;
}

export interface PrepQuestionsOfferTarget {
  jdId: string;
  /** The tailoring run the saved résumé came from, when known. */
  sessionId: string | null;
  title: string;
  /** A button was pressed for this, so it has to answer at once, and say so
   * if it can't. Otherwise it follows a save, and is only shown when there
   * is something to ask. */
  asked?: boolean;
}

export const usePrepQuestionsStore = create<PrepQuestionsState>(() => ({
  pending: {},
  errors: {},
  offer: null,
}));

/** Ask whether to make this JD's interview questions. */
export function offerPrepQuestions(target: PrepQuestionsOfferTarget): void {
  usePrepQuestionsStore.setState({ offer: target });
}

/** The question was answered, or no longer applies. */
export function clearPrepQuestionsOffer(): void {
  usePrepQuestionsStore.setState({ offer: null });
}

function without(record: Record<string, string>, jdId: string): Record<string, string> {
  const next = { ...record };
  delete next[jdId];
  return next;
}

export function dismissPrepError(jdId: string): void {
  usePrepQuestionsStore.setState((s) => ({ errors: without(s.errors, jdId) }));
}

const NOT_MADE = "The questions couldn't be made. The credits they used were returned.";

const idsFor = (list: PrepQuestionWithJdOut[] | undefined, jdId: string) =>
  new Set((list ?? []).filter((q) => q.jd_id === jdId).map((q) => q.id));

/** Waits while the server is making this JD's set. `waited`: it was, at
 * first asking. Throws what the server said if it can't be reached for a
 * while, or refuses. */
async function untilMade(jdId: string): Promise<{ details: JDDetails; waited: boolean }> {
  let waited = false;
  const details = await pollUntil(
    () => apiClient.getJdDetails(jdId),
    (d) => {
      if (d.questions_pending) waited = true;
      return !d.questions_pending;
    },
  );
  return { details, waited };
}

/** Whether questions other than `before` are there for this JD now. */
async function hasNewSet(queryClient: QueryClient, jdId: string, before: Set<string>): Promise<boolean> {
  const list = await apiClient.getMyQuestions();
  queryClient.setQueryData(["myQuestions"], list);
  return [...idsFor(list, jdId)].some((id) => !before.has(id));
}

async function finish(queryClient: QueryClient, jdId: string, error: string | null): Promise<void> {
  // The jobs on screen still say "being made", and would be watched again.
  queryClient.setQueryData<JobDescription[]>(["jds"], (jds) =>
    jds?.map((j) => (j.id === jdId ? { ...j, questions_pending: false } : j)),
  );
  queryClient.setQueryData<JDDetails>(["jdDetails", jdId], (d) => d && { ...d, questions_pending: false });
  usePrepQuestionsStore.setState((s) => ({
    pending: without(s.pending, jdId),
    errors: error ? { ...s.errors, [jdId]: error } : s.errors,
  }));
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["jdDetails", jdId] }),
    queryClient.invalidateQueries({ queryKey: ["myQuestions"] }),
    // A practice page's list (a regenerated set replaces it).
    queryClient.invalidateQueries({ queryKey: ["questions"] }),
    // Making a set costs credits.
    queryClient.invalidateQueries({ queryKey: ["subscription"] }),
  ]);
}

/** Make (or fetch the existing) interview questions for a saved JD — or,
 * with `regenerate`, a new set in place of the existing one. Resolves once
 * they exist; never rejects — a failure is kept in `errors` (and a failed
 * regenerate leaves the old set). A second call while one is running for the
 * same JD is a no-op. */
export async function startPrepQuestions(
  queryClient: QueryClient,
  jdId: string,
  opts: { sessionId?: string | null; title?: string; regenerate?: boolean } = {},
): Promise<void> {
  const { pending } = usePrepQuestionsStore.getState();
  if (jdId in pending) return;
  usePrepQuestionsStore.setState((s) => ({
    pending: { ...s.pending, [jdId]: opts.title ?? "" },
    errors: without(s.errors, jdId),
  }));
  const before = idsFor(queryClient.getQueryData<PrepQuestionWithJdOut[]>(["myQuestions"]), jdId);
  let error: string | null = null;
  try {
    const sessionId = opts.sessionId ?? undefined;
    const reply = await (opts.regenerate
      ? apiClient.generateJdPrepQuestions(jdId, sessionId, { regenerate: true })
      : apiClient.generateJdPrepQuestions(jdId, sessionId));
    if (reply.pending) {
      await untilMade(jdId);
      if (!(await hasNewSet(queryClient, jdId, before))) error = NOT_MADE;
    }
  } catch (err) {
    error = err instanceof Error ? err.message : "Couldn't make interview questions. Try again.";
    // Out of credits: the app-wide dialog has said so, and what to do.
    if ((err as { status?: number } | null)?.status === 402) error = null;
    else if (lostReply(err)) {
      try {
        const { details } = await untilMade(jdId);
        const made =
          (await hasNewSet(queryClient, jdId, before)) ||
          (!opts.regenerate && details.questions_total > 0 && details.questions_match_resume === true);
        if (made) error = null;
      } catch {
        // Still out of reach: the first error stands. Asking again is safe,
        // the server makes and charges for one set at a time.
      }
    }
  }
  await finish(queryClient, jdId, error);
}

/** Follows a set this page didn't start (or started before a refresh). */
async function watchPrepQuestions(queryClient: QueryClient, jdId: string, title: string): Promise<void> {
  if (jdId in usePrepQuestionsStore.getState().pending) return;
  usePrepQuestionsStore.setState((s) => ({ pending: { ...s.pending, [jdId]: title }, errors: without(s.errors, jdId) }));
  const before = idsFor(queryClient.getQueryData<PrepQuestionWithJdOut[]>(["myQuestions"]), jdId);
  let error: string | null = null;
  try {
    const { waited } = await untilMade(jdId);
    if (waited && !(await hasNewSet(queryClient, jdId, before))) error = NOT_MADE;
  } catch {
    // Unknown, so nothing is claimed; the lists are fetched again below.
  }
  await finish(queryClient, jdId, error);
}

/** Shows sets the server says are being made as being made here too. */
export function useWatchPrepQuestions(jobs: { id: string; title: string; questions_pending?: boolean }[]): void {
  const queryClient = useQueryClient();
  const making = jobs.filter((j) => j.questions_pending);
  const key = making.map((j) => j.id).join();
  useEffect(() => {
    for (const j of making) void watchPrepQuestions(queryClient, j.id, j.title);
    // `making` is a new array each time; its ids say when it has changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, queryClient]);
}
