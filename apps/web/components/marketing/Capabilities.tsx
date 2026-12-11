import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { RESUME_TEMPLATES } from "@/lib/resume-templates";
import { EXAMPLE_TAG, EYEBROW, H2, H3 } from "./cta";
import { HumanizeDemo } from "./HumanizeDemo";
import { Reveal } from "./Reveal";
import { TemplateStrip } from "./TemplateStrip";
import { TrackingDemo } from "./TrackingDemo";
import { LearningCard, QuestionCard } from "./PrepCards";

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
          <Link href="/features" className="group mt-lg inline-flex items-center gap-xs text-[15px] font-semibold text-[var(--ink)] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]">
            See every feature
            <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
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
      {text && <p className={`mt-md max-w-[32rem] text-[17px] leading-[1.6] ${dark ? "text-[#b5b5b5]" : "text-[var(--slate)]"}`}>{text}</p>}
    </Reveal>
  );
}

function Column({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex w-[84%] shrink-0 snap-start scroll-ml-gutter flex-col gap-md sm:w-[60%] lg:w-auto">
      <div>
        <p className="text-[18px] font-semibold tracking-[-0.01em] text-white">{title}</p>
        <p className="mt-[6px] text-[15px] leading-[1.55] text-[#b5b5b5]">{text}</p>
      </div>
      {children}
    </div>
  );
}
