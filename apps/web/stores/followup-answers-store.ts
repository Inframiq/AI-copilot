import { create } from "zustand";
import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { patchQuestion } from "@/lib/interview";
import { lostReply, pollUntil } from "@/lib/lost-reply";
import type { PrepFollowupOut, PrepQuestionOut } from "@career-copilot/types";

/**
 * Follow-up answers being written right now, by follow-up. Held outside the
 * question's card, which goes when another question is opened: coming back
 * used to show the button again for an answer already being written, and a
 * failure went unseen.
 */
interface FollowupAnswersState {
  writing: Record<string, true>;
  errors: Record<string, string>;
}

export const useFollowupAnswers = create<FollowupAnswersState>(() => ({ writing: {}, errors: {} }));

function settle(id: string, error: string | null): void {
  useFollowupAnswers.setState((s) => {
    const writing = { ...s.writing };
    delete writing[id];
    return { writing, errors: error ? { ...s.errors, [id]: error } : s.errors };
  });
}

/** The question's follow-ups once this answer is no longer being written. */
async function untilWritten(question: PrepQuestionOut, followupId: string): Promise<PrepFollowupOut[] | null> {
  const chainIn = (list: PrepQuestionOut[]) => list.find((q) => q.id === question.id)?.followups ?? null;
  const list = await pollUntil(
    () => apiClient.getQuestions(question.session_id),
    (questions) => !chainIn(questions)?.some((f) => f.id === followupId && f.writing),
  );
  return chainIn(list);
}

/** Writes one follow-up's likely answer (charged once; the server returns one
 * already written free). Never rejects: why it failed is kept in `errors`. */
export async function writeFollowupAnswer(
  queryClient: QueryClient, question: PrepQuestionOut, followupId: string,
): Promise<void> {
  if (useFollowupAnswers.getState().writing[followupId]) return;
  useFollowupAnswers.setState((s) => {
    const errors = { ...s.errors };
    delete errors[followupId];
    return { writing: { ...s.writing, [followupId]: true }, errors };
  });
  let error: string | null = null;
  try {
    patchQuestion(queryClient, question, { followups: await apiClient.answerFollowup(followupId) });
  } catch (e) {
    error = e instanceof Error && e.message ? e.message : "Couldn't write this answer. Try again.";
    const status = (e as { status?: number } | null)?.status;
    // 409: another tab is writing it, or the set has been replaced.
    if (lostReply(e) || status === 409) {
      try {
        const chain = await untilWritten(question, followupId);
        if (chain) patchQuestion(queryClient, question, { followups: chain });
        if (chain?.find((f) => f.id === followupId)?.answer) error = null;
      } catch {
        // Out of reach still: the first error stands, and asking again for
        // an answer that was written returns it free.
      }
    }
    if (status === 404 || status === 409) {
      void queryClient.invalidateQueries({ queryKey: ["questions", question.session_id] });
      void queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
    }
  }
  settle(followupId, error);
  void queryClient.invalidateQueries({ queryKey: ["subscription"] });
}
