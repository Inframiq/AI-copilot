"use client";
import type { PrepQuestionOut } from "@career-copilot/types";

/**
 * The session's topics, each jumping to its first question.
 *
 * "list" is the laptop's sidebar. "strip" is the same thing for phones: a
 * row of chips above the question — a 256px sidebar beside the card left a
 * 360px screen too narrow for the question, which ran off its right edge.
 */
export function TopicList({
  questions,
  activeIndex,
  onSelect,
  layout = "list",
}: {
  questions: PrepQuestionOut[];
  activeIndex: number;
  onSelect: (i: number) => void;
  layout?: "list" | "strip";
}) {
  const topics = [...new Set(questions.map((q) => q.topic))];
  const strip = layout === "strip";

  return (
    <div
      role="tablist"
      aria-label="Topics"
      className={
        strip
          ? "-mx-gutter flex gap-xs overflow-x-auto px-gutter pb-xs [scrollbar-width:none]"
          : "flex flex-col gap-0.5"
      }
    >
      {topics.map((topic) => {
        const topicQs = questions.filter((q) => q.topic === topic);
        const isActive = topicQs.some(
          (q) => questions.indexOf(q) === activeIndex
        );
        return (
          <button
            key={topic}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(questions.indexOf(topicQs[0]))}
            className={
              strip
                ? `flex shrink-0 items-center gap-xs h-8 rounded-lg border px-3 text-label-sm transition-colors ${
                    isActive
                      ? "border-primary bg-primary-fixed text-on-primary-fixed-variant"
                      : "border-outline-variant text-on-surface-variant active:bg-surface-container-low"
                  }`
                : `rounded-lg px-3 py-2.5 text-left text-label-md transition-colors ${
                    isActive
                      ? "bg-surface-container text-on-surface"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                  }`
            }
          >
            {strip ? (
              <>
                {topic}
                <span className="tabular text-caption opacity-70">{topicQs.length}</span>
              </>
            ) : (
              <span className="flex items-center gap-sm">
                {topic}
                <span className="ml-auto text-label-sm font-normal tabular text-on-surface-variant">{topicQs.length}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
