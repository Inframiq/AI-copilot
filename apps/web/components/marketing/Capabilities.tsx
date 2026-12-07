import { Check, MinusCircle } from "@phosphor-icons/react/dist/ssr";
import { RESUME_TEMPLATES, TEMPLATE_SET_LABELS } from "@/lib/resume-templates";
import { EXAMPLE_TAG, EYEBROW, H2, H3, LEAD, MONO } from "./cta";
import { HumanizeDemo } from "./HumanizeDemo";
import { Reveal } from "./Reveal";
import { TemplateStrip } from "./TemplateStrip";
import { TrackingDemo } from "./TrackingDemo";

/**
 * What KripaX does, feature by feature, each in its own composition:
 * analysis and tailoring as split rows, the Builder as a full-width strip of
 * the real templates, cover letters and interview prep as an uneven pair,
 * and tracking with the Learning Path on an ink band. Every demo uses
 * example content and says so.
 */
export function Capabilities() {
  return (
    <section id="features" className="scroll-mt-[68px]">
      <div className="mx-auto max-w-[1240px] px-gutter pt-[112px] sm:pt-[144px]">
        <Reveal className="max-w-[46rem]">
          <p className={`${EYEBROW} text-[var(--blue)]`}>What KripaX does</p>
          <h2 className={`${H2} mt-md text-[var(--ink)]`}>Everything between the job post and the interview.</h2>
        </Reveal>

        {/* Analysis */}
        <div className="mt-[88px] grid gap-xl lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-[80px]">
          <Copy
            label="Job description analysis"
            title="Know where you match before you rewrite anything."
            text="Paste a job description and KripaX lists what it asks for, how much each requirement matters, and which ones your résumé already shows. The match score is KripaX's own estimate of keyword coverage, not a score from any applicant tracking system."
          />
          <Reveal delay={0.1}>
            <AnalysisCard />
          </Reveal>
        </div>

        {/* Tailoring and Humanize */}
        <div className="mt-[120px] grid gap-xl lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center lg:gap-[80px]">
          <div className="order-2 lg:order-1">
            <HumanizeDemo />
          </div>
          <div className="order-1 lg:order-2">
            <Copy
              label="Tailoring and Humanize"
              title="Your experience, in the job's words. At the level you choose."
              text="Tailoring rewrites your points to reflect the job while keeping what you actually did. The Humanize level sets how far it goes: closer to your own phrasing, or closer to the job's exact keywords."
            />
          </div>
        </div>
      </div>

      {/* Builder and templates */}
      <div className="mt-[120px] bg-[var(--mist)] py-[96px]">
        <div className="mx-auto grid max-w-[1240px] gap-lg px-gutter lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-end">
          <Copy
            label="Résumé Builder"
            title="Build from your profile. Pick a layout that fits."
            text={`Start a résumé from the details in your profile, or from one you upload, and switch between ${RESUME_TEMPLATES.length} templates in two sets: ${TEMPLATE_SET_LABELS.professional.toLowerCase()} and ${TEMPLATE_SET_LABELS.student.toLowerCase()}. Export to PDF when it is ready.`}
          />
          <p className={`${EXAMPLE_TAG} text-[var(--slate-2)] lg:text-right`}>The actual templates</p>
        </div>
        <div className="mt-xl">
          <TemplateStrip />
        </div>
      </div>

      {/* Cover letters and interview prep */}
      <div className="mx-auto max-w-[1240px] px-gutter py-[120px]">
        <div className="grid gap-[72px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-[80px]">
          <div className="flex flex-col gap-xl">
            <Copy
              label="Cover letters"
              title="A first draft that already knows the job."
              text="Draft a cover letter from your résumé and the job description, then edit it and keep it with that job."
            />
            <Reveal delay={0.1}>
              <LetterSheet />
            </Reveal>
          </div>
          <div className="flex flex-col gap-xl lg:pt-[120px]">
            <Copy
              label="Interview preparation"
              title="Questions for this job, from your résumé and its gaps."
              text="Questions are written from the job description and your résumé: where your experience overlaps with the role, and where it does not. Each comes with a suggested answer drawn from your résumé and a likely follow-up."
            />
            <Reveal delay={0.1}>
              <QuestionStack />
            </Reveal>
          </div>
        </div>
      </div>

      {/* Tracking and the Learning Path */}
      <div className="bg-[var(--ink)] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-[72px] px-gutter py-[112px] lg:grid-cols-2 lg:gap-[80px]">
          <div className="flex flex-col gap-xl">
            <Copy
              dark
              label="Job tracking"
              title="Every application, and where it stands."
              text="Each job you save keeps its status, from not applied to offer. Move one to Interview and KripaX offers to prepare you for it."
            />
            <TrackingDemo />
          </div>
          <div className="flex flex-col gap-xl">
            <Copy
              dark
              label="Learning Path"
              title="Turn the gaps into a plan."
              text="Skills a job asks for that your résumé does not show can go on your Learning Path, with the job they came from. Mark each one as you work through it."
            />
            <LearningCard />
          </div>
        </div>
      </div>
    </section>
  );
}

function Copy({ label, title, text, dark = false }: { label: string; title: string; text: string; dark?: boolean }) {
  return (
    <Reveal>
      <p className={`${EYEBROW} ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`}>{label}</p>
      <h3 className={`${H3} mt-sm ${dark ? "text-white" : "text-[var(--ink)]"}`}>{title}</h3>
      <p className={`${LEAD} mt-md max-w-[34rem] ${dark ? "text-[#b9bec8]" : "text-[var(--slate)]"}`}>{text}</p>
    </Reveal>
  );
}

const CARD = "rounded-[8px] bg-white shadow-[0_0_0_1px_rgba(10,12,16,0.06),0_30px_60px_-40px_rgba(10,12,16,0.35)]";
const MARK = "rounded-[3px] bg-[var(--blue-soft)] px-[3px] text-[var(--blue)]";

function AnalysisCard() {
  const rows = [
    { term: "SQL", weight: "High", found: true },
    { term: "Stakeholder reporting", weight: "High", found: true },
    { term: "Dashboarding", weight: "Medium", found: false },
    { term: "Python", weight: "Low", found: false },
  ];
  return (
    <div className={`${CARD} grid overflow-hidden md:grid-cols-2`}>
      <div className="border-b border-[var(--line)] p-lg md:border-b-0 md:border-r">
        <div className="flex items-center justify-between">
          <span className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Job description</span>
          <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
        </div>
        <p className="mt-md text-[15px] leading-[1.7] text-[var(--ink)]">
          We are hiring a Data Analyst to own <mark className={MARK}>SQL</mark> reporting for operations, build{" "}
          <mark className={MARK}>dashboards</mark> the team checks daily, and share findings through regular{" "}
          <mark className={MARK}>stakeholder reporting</mark>. <mark className={MARK}>Python</mark> is a plus.
        </p>
      </div>
      <div className="p-lg">
        <span className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Against your résumé</span>
        <ul className="mt-sm divide-y divide-[var(--line)]">
          {rows.map((r) => (
            <li key={r.term} className="flex items-center gap-sm py-[10px] text-[14px]">
              {r.found ? (
                <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-white">
                  <Check size={9} weight="bold" />
                </span>
              ) : (
                <MinusCircle size={16} className="shrink-0 text-[var(--slate-2)]" aria-hidden />
              )}
              <span className={`flex-1 ${r.found ? "text-[var(--ink)]" : "text-[var(--slate)]"}`}>
                {r.term}
                <span className="sr-only">{r.found ? ", shown on your résumé" : ", not shown on your résumé"}</span>
              </span>
              <span className={`${MONO} text-[11px] uppercase tracking-[0.08em] text-[var(--slate-2)]`}>{r.weight}</span>
            </li>
          ))}
        </ul>
        <div className="mt-md flex items-baseline justify-between border-t border-[var(--line)] pt-sm">
          <span className="text-[13px] text-[var(--slate)]">Job match estimate</span>
          <span className={`${MONO} text-[15px] font-medium text-[var(--ink)]`}>61</span>
        </div>
      </div>
    </div>
  );
}

function LetterSheet() {
  return (
    <div className={`${CARD} relative p-lg sm:p-xl`}>
      <span className={`${EXAMPLE_TAG} absolute right-lg top-lg text-[var(--slate-2)]`}>Example</span>
      <p className="text-[14px] text-[var(--slate)]">Data Analyst · Example Retail</p>
      <p className="mt-lg text-[15px] leading-[1.75] text-[var(--ink)]">Dear hiring team,</p>
      <p className="mt-sm text-[15px] leading-[1.75] text-[var(--ink)]">
        The weekly delivery reports I built for our operations team are the closest match to this role: SQL
        queries, a fixed schedule, and findings the team acted on.
      </p>
      <div className="mt-md flex flex-col gap-[10px]" aria-hidden>
        <span className="h-[7px] w-full rounded-full bg-[var(--mist)]" />
        <span className="h-[7px] w-[92%] rounded-full bg-[var(--mist)]" />
        <span className="h-[7px] w-[70%] rounded-full bg-[var(--mist)]" />
      </div>
    </div>
  );
}

function QuestionStack() {
  const questions = [
    {
      kind: "Technical",
      source: "Where you overlap",
      text: "Walk us through a SQL query behind your weekly delay reports. How did you check the numbers were right?",
    },
    {
      kind: "Behavioral",
      source: "Where you overlap",
      text: "Tell us about a time an operations stakeholder disagreed with what a report showed.",
    },
    {
      kind: "Technical",
      source: "From a gap: Dashboarding",
      text: "This role builds dashboards. How would you turn a weekly report into one the team checks every day?",
    },
  ];
  return (
    <ol className="flex flex-col gap-sm">
      {questions.map((q, i) => (
        <li
          key={q.text}
          className={`${CARD} p-lg ${i === 2 ? "ring-1 ring-[var(--blue)]/30" : ""}`}
          style={{ marginLeft: `${i * 4}%` }}
        >
          <div className="flex flex-wrap items-center gap-xs">
            <span className={`${MONO} rounded-full bg-[var(--mist)] px-sm py-[2px] text-[11px] uppercase tracking-[0.08em] text-[var(--ink)]`}>
              {q.kind}
            </span>
            <span className={`text-[12px] ${i === 2 ? "text-[var(--blue)]" : "text-[var(--slate-2)]"}`}>{q.source}</span>
            {i === 0 && <span className={`${EXAMPLE_TAG} ml-auto text-[var(--slate-2)]`}>Example</span>}
          </div>
          <p className="mt-sm text-[15px] leading-[1.6] text-[var(--ink)]">{q.text}</p>
        </li>
      ))}
    </ol>
  );
}

function LearningCard() {
  const items = [
    { skill: "Dashboarding", from: "Data Analyst", status: "Learning" },
    { skill: "Python", from: "Data Analyst", status: "Not started" },
    { skill: "dbt", from: "Analytics Engineer", status: "Done" },
  ];
  return (
    <div className="rounded-[8px] bg-[var(--ink-2)] p-lg shadow-[0_0_0_1px_var(--ink-line)]">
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
