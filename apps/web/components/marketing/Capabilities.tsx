import { RESUME_TEMPLATES } from "@/lib/resume-templates";
import { EXAMPLE_TAG, EYEBROW, H2, H3, MONO } from "./cta";
import { HumanizeDemo } from "./HumanizeDemo";
import { Reveal } from "./Reveal";
import { TemplateStrip } from "./TemplateStrip";
import { TrackingDemo } from "./TrackingDemo";

/**
 * What KripaX does beyond the review, in three groups: tailor (the Humanize
 * control), build (the real templates, and cover letters), and prepare and
 * track (interview questions, job status, the Learning Path). Analysis is
 * not repeated here: the hero and the review already show it. Every demo
 * uses example content and says so.
 */
export function Capabilities() {
  return (
    <section id="features" className="scroll-mt-[68px]">
      <div className="mx-auto max-w-[1240px] px-gutter pt-[112px] sm:pt-[144px]">
        <Reveal className="max-w-[46rem]">
          <p className={`${EYEBROW} text-[var(--blue)]`}>What KripaX does</p>
          <h2 className={`${H2} mt-md text-[var(--ink)]`}>Everything between the job post and the interview.</h2>
        </Reveal>

        <div className="mt-[80px] grid gap-xl lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-[80px]">
          <Copy
            label="Tailor"
            title="Your words or the job's. You set the level."
            text="The Humanize level sets how closely a rewrite follows the job's exact keywords. What you did, and every figure, stays the same."
          />
          <Reveal delay={0.1}>
            <HumanizeDemo />
          </Reveal>
        </div>
      </div>

      <div className="mt-[112px] bg-[var(--mist)] py-[96px]">
        <div className="mx-auto grid max-w-[1240px] gap-lg px-gutter lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-end">
          <Copy
            label="Build"
            title="Build the résumé. Then the letter."
            text={`${RESUME_TEMPLATES.length} templates for students and working professionals, exported to PDF. Cover letters are drafted from your résumé and the job, and kept with it.`}
          />
          <p className={`${EXAMPLE_TAG} text-[var(--slate-2)] lg:text-right`}>The actual templates</p>
        </div>
        <div className="mt-xl">
          <TemplateStrip />
        </div>
      </div>

      <div className="bg-[var(--ink)] text-white">
        <div className="mx-auto max-w-[1240px] px-gutter py-[112px]">
          <Copy dark label="Prepare and track" title="From application to interview." />
          {/* Phone: a swipeable row, side by side like the laptop. */}
          <div className="scrollbar-none -mx-gutter mt-[56px] flex snap-x snap-mandatory gap-sm overflow-x-auto px-gutter pb-md lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-lg lg:overflow-visible lg:px-0 lg:pb-0">
            <Column
              title="Interview prep"
              text="Questions from the job and your résumé, each with a suggested answer and a likely follow-up."
            >
              <QuestionCard />
            </Column>
            <Column title="Job tracking" text="Every saved job keeps its status. Move one to Interview and KripaX offers to prepare you.">
              <TrackingDemo />
            </Column>
            <Column title="Learning Path" text="Skills a job asks for that your résumé does not show, kept as a plan.">
              <LearningCard />
            </Column>
          </div>
        </div>
      </div>
    </section>
  );
}

function Copy({ label, title, text, dark = false }: { label: string; title: string; text?: string; dark?: boolean }) {
  return (
    <Reveal>
      <p className={`${EYEBROW} ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`}>{label}</p>
      <h3 className={`${H3} mt-sm ${dark ? "text-white" : "text-[var(--ink)]"}`}>{title}</h3>
      {text && <p className={`mt-md max-w-[32rem] text-[17px] leading-[1.6] ${dark ? "text-[#b9bec8]" : "text-[var(--slate)]"}`}>{text}</p>}
    </Reveal>
  );
}

function Column({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex w-[84%] shrink-0 snap-start scroll-ml-gutter flex-col gap-md sm:w-[60%] lg:w-auto">
      <div>
        <p className="text-[18px] font-semibold tracking-[-0.01em] text-white">{title}</p>
        <p className="mt-[6px] text-[15px] leading-[1.55] text-[#b9bec8]">{text}</p>
      </div>
      {children}
    </div>
  );
}

const DARK_CARD = "rounded-[8px] bg-[var(--ink-2)] p-lg shadow-[0_0_0_1px_var(--ink-line)]";

function QuestionCard() {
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
        <span className="text-[13px] font-medium text-[#b9bec8]">Data Analyst</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>
      <ol className="mt-md flex flex-col divide-y divide-[var(--ink-line)]">
        {questions.map((q, i) => (
          <li key={q.text} className="py-[12px]">
            <div className="flex flex-wrap items-center gap-xs">
              <span className={`${MONO} rounded-full bg-[var(--ink-line)] px-sm py-[2px] text-[11px] uppercase tracking-[0.08em] text-[#d6d9df]`}>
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

function LearningCard() {
  const items = [
    { skill: "Dashboarding", from: "Data Analyst", status: "Learning" },
    { skill: "Python", from: "Data Analyst", status: "Not started" },
    { skill: "dbt", from: "Analytics Engineer", status: "Done" },
  ];
  return (
    <div className={DARK_CARD}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-[#b9bec8]">Learning Path</span>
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
                it.status === "Learning" ? "bg-[var(--blue)] text-white" : "bg-[var(--ink-line)] text-[#b9bec8]"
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
