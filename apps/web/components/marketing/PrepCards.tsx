import { EXAMPLE_TAG, MONO } from "./cta";

/**
 * Example cards for interview prep and the Learning Path, in the dark
 * section's style: on the landing page (Capabilities) and the Features page.
 */
const DARK_CARD = "rounded-[8px] bg-[var(--ink-2)] p-lg shadow-[0_0_0_1px_var(--ink-line)]";

export function QuestionCard() {
  const questions = [
    {
      kind: "Technical",
      source: "Where you overlap",
      text: "Walk us through a SQL query behind your weekly delay reports. How did you check the numbers?",
    },
    {
      kind: "Technical",
      source: "From a gap: Dashboarding",
      text: "How would you turn a weekly report into a dashboard the team checks every day?",
    },
  ];
  return (
    <div className={DARK_CARD}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-[#b5b5b5]">Data Analyst</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>
      <ol className="mt-md flex flex-col divide-y divide-[var(--ink-line)]">
        {questions.map((q, i) => (
          <li key={q.text} className="py-[12px]">
            <div className="flex flex-wrap items-center gap-xs">
              <span className={`${MONO} rounded-full bg-[var(--ink-line)] px-sm py-[2px] text-[11px] uppercase tracking-[0.08em] text-[#d4d4d4]`}>
                {q.kind}
              </span>
              <span className={`text-[12px] ${i === 1 ? "text-[var(--blue-on-dark)]" : "text-[var(--slate-2)]"}`}>{q.source}</span>
            </div>
            <p className="mt-sm text-[14px] leading-[1.55] text-white">{q.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function LearningCard() {
  const items = [
    { skill: "Dashboarding", from: "Data Analyst", status: "Learning" },
    { skill: "Python", from: "Data Analyst", status: "Not started" },
    { skill: "dbt", from: "Analytics Engineer", status: "Done" },
  ];
  return (
    <div className={DARK_CARD}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-[#b5b5b5]">Learning Path</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>
      <ul className="mt-md divide-y divide-[var(--ink-line)]">
        {items.map((it) => (
          <li key={it.skill} className="flex items-center gap-md py-[12px]">
            <div className="min-w-0 flex-1">
              <p className={`text-[15px] font-medium ${it.status === "Done" ? "text-[var(--slate-2)] line-through" : "text-white"}`}>{it.skill}</p>
              <p className="text-[13px] text-[var(--slate-2)]">From {it.from}</p>
            </div>
            <span
              className={`${MONO} shrink-0 rounded-full px-sm py-[3px] text-[12px] ${
                it.status === "Learning" ? "bg-[var(--blue)] text-white" : "bg-[var(--ink-line)] text-[#b5b5b5]"
              }`}
            >
              {it.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
