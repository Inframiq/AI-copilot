"use client";
import { useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { PrepQuestionOut } from "@career-copilot/types";

export const TOPICS = ["Technical", "Behavioral", "HR & Culture"] as const;
export type Topic = (typeof TOPICS)[number];

/** The topic a question is filed under, in the Interview Center and in
 * practice alike. */
export function topicOf(topic: string): Topic {
  // New sets name one of the topics exactly. Matching words came first, and
  // "culture" is a Behavioral word, so every HR & Culture question was filed
  // under Behavioral and that tab was always empty.
  const exact = TOPICS.find((t) => t === topic);
  if (exact) return exact;
  // Older sets: a free-form topic name.
  const l = topic.toLowerCase();
  if (
    /algorithm|system design|coding|technical|data structure|database|api|architecture|programming|react|typescript|javascript|python|frontend|backend|cloud|devops|fullstack|node|sql|css|html|git|docker|kubernetes|aws|java|c\+\+|golang|linux|rest|graphql|ci\/cd|framework|testing|security|infrastructure/.test(l)
  )
    return "Technical";
  if (/behavioral|teamwork|leadership|conflict|communication|collaboration|management|culture|situational|career/.test(l)) return "Behavioral";
  return "HR & Culture";
}

/** The order questions are practiced in: topic by topic, then as written. */
export function inPracticeOrder<T extends Pick<PrepQuestionOut, "topic" | "order_index">>(questions: T[]): T[] {
  return [...questions].sort(
    (a, b) => TOPICS.indexOf(topicOf(a.topic)) - TOPICS.indexOf(topicOf(b.topic)) || a.order_index - b.order_index,
  );
}

/** Changes one question wherever it is shown: the Interview Center's list and
 * its own set's. They were changed one at a time, so a question marked on one
 * page was unmarked on the other until something fetched it again. */
export function patchQuestion(
  queryClient: QueryClient, question: Pick<PrepQuestionOut, "id" | "session_id">, change: Partial<PrepQuestionOut>,
): void {
  for (const queryKey of [["myQuestions"], ["questions", question.session_id]]) {
    queryClient.setQueryData<PrepQuestionOut[]>(queryKey, (list) =>
      list?.map((q) => (q.id === question.id ? { ...q, ...change } : q)),
    );
  }
}

/** What to say when a practice mark didn't save (it is undone). */
export function practiceSaveError(practiced = true): string {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return `You're offline - this wasn't ${practiced ? "marked as practiced" : "changed"}. Try again once you're back online.`;
  }
  return practiced
    ? "Couldn't mark this as practiced - it wasn't saved. Try again."
    : "Couldn't change this - it is still marked as practiced. Try again.";
}

/** Marks a question practiced, or not practiced after all. It shows at once
 * and is put back if the save fails, with why in `error`. */
export function usePractice() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const saving = useRef(new Set<string>());

  async function setPracticed(question: PrepQuestionOut, practiced: boolean): Promise<void> {
    if (saving.current.has(question.id)) return;
    saving.current.add(question.id);
    setError(null);
    // A list already on its way would land on top of this with the old mark.
    await Promise.all([
      queryClient.cancelQueries({ queryKey: ["myQuestions"] }),
      queryClient.cancelQueries({ queryKey: ["questions", question.session_id] }),
    ]);
    patchQuestion(queryClient, question, { practiced_at: practiced ? new Date().toISOString() : null });
    try {
      const updated = await apiClient.markQuestionPracticed(question.id, practiced);
      patchQuestion(queryClient, question, { practiced_at: updated.practiced_at });
      void queryClient.invalidateQueries({ queryKey: ["jdDetails"] });
    } catch (err) {
      patchQuestion(queryClient, question, { practiced_at: question.practiced_at });
      const replaced = (err as { status?: number } | null)?.status === 404;
      setError({
        id: question.id,
        message: replaced ? "This question was replaced by a newer set." : practiceSaveError(practiced),
      });
      if (replaced) {
        void queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
        void queryClient.invalidateQueries({ queryKey: ["questions"] });
      }
    } finally {
      saving.current.delete(question.id);
    }
  }

  return { setPracticed, error };
}
