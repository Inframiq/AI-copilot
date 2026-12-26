import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowsLeftRight,
  Briefcase,
  ChatCircleText,
  Envelope,
  FileMagnifyingGlass,
  ListChecks,
  MagnifyingGlass,
  Path,
  SlidersHorizontal,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import { HumanizeDemo } from "@/components/marketing/HumanizeDemo";
import { TemplateStrip } from "@/components/marketing/TemplateStrip";
import { TrackingDemo } from "@/components/marketing/TrackingDemo";
import { LearningCard, QuestionCard } from "@/components/marketing/PrepCards";
import { FinalCta } from "@/components/marketing/FinalCta";
import { Reveal } from "@/components/marketing/Reveal";
import { EXAMPLE_TAG, EYEBROW, H3, FIGURE } from "@/components/marketing/cta";
import { ExampleCard, Facts, NextPage, PageHero, PhotoWithCard, SectionHead, SitePage } from "@/components/marketing/site/kit";
import { AtsCheckCard, AtsScoreCard, CoverLetterCard, RequirementsCard, ReviewCard } from "@/components/marketing/site/examples";
import { RESUME_TEMPLATES } from "@/lib/resume-templates";

export const metadata: Metadata = {
  title: "Features - JD Analyzer, Resume Tailoring, ATS Check, Interview Prep",
  description:
    "Every KripaX feature: job description analysis, tailoring you review point by point, resume templates, the ATS check, cover letters and interview prep.",
  alternates: { canonical: "/features" },
};

const studentTemplates = RESUME_TEMPLATES.filter((t) => t.set === "student").length;
const proTemplates = RESUME_TEMPLATES.length - studentTemplates;

const INDEX: { id: string; name: string; line: string; icon: Icon }[] = [
  { id: "analyzer", name: "JD Analyzer", line: "What the job asks for, and how much", icon: MagnifyingGlass },
  { id: "review", name: "Tailoring review", line: "Every rewrite beside your words", icon: ArrowsLeftRight },
  { id: "humanize", name: "Humanize level", line: "Your phrasing or the job's", icon: SlidersHorizontal },
  { id: "builder", name: "Builder and templates", line: `${RESUME_TEMPLATES.length} templates, PDF export`, icon: Briefcase },
  { id: "ats-checker", name: "ATS Checker", line: "Any résumé, scored out of 100", icon: FileMagnifyingGlass },
  { id: "cover-letters", name: "Cover letters", line: "From the résumé you sent", icon: Envelope },
  { id: "interview", name: "Interview prep", line: "Questions, answers, follow-ups", icon: ChatCircleText },
  { id: "tracking", name: "Job tracking", line: "Every application's status", icon: ListChecks },
  { id: "learning", name: "Learning Path", line: "Gaps, kept as a plan", icon: Path },
];

export default function FeaturesPage() {
  return (
    <SitePage>
      <PageHero
        eyebrow="Features"
        title={
          <>
            Everything between the job post <span className="text-[var(--blue)]">and the interview.</span>
          </>
        }
        lead="Read the job, tailor the résumé you already have, check it the way software reads it, and walk into the interview ready for what it claims."
        secondary={{ href: "/how-it-works", label: "How it works" }}
        photo={{ src: "/photos/office-lobby.jpg", alt: "Two people talking in a bright office lobby with tall windows", position: "25% 60%" }}
      >
        <FeatureIndex />
      </PageHero>

      <Feature
        id="analyzer"
        eyebrow="Analyze"
        title="JD Analyzer"
        text="Paste a job description and see it the way a careful recruiter would: the requirements, how much each one matters, and where your résumé already stands against them."
        facts={[
          "Each requirement is weighted High, Medium or Low from the job's own wording.",
          "Every one is marked as on your résumé, in your experience under other words, or not shown yet.",
          "Analyses are saved by name with their job, and a repeat of the same job and résumé is served from the saved result.",
        ]}
        visual={<RequirementsCard />}
      />

      <Feature
        id="review"
        tone="mist"
        flip
        eyebrow="Tailor"
        title="A review you control, point by point"
        text="Tailoring rewords the points you already wrote in the job's language. Nothing goes on your résumé until you have seen it next to your own wording."
        facts={[
          "Use the rewrite, keep your original, or edit it: each point has its own switch.",
          "Choose points swaps any point for another of your own from the same job or project.",
          "Auto-select picks the strongest points and skills in one click; anything your résumé doesn't back waits for your tick.",
          "A point with no number gets a question, so every figure comes from you.",
          "The job match estimate moves with each point you keep, shown to one decimal.",
        ]}
        visual={<ReviewCard />}
      />

      <Feature
        id="humanize"
        eyebrow="Tailor"
        title="Your words or the job's. You set the level."
        text="The Humanize level runs from Natural, close to how you wrote it, to ATS Max, close to the job's exact keywords. What you did and every figure stay the same; only the wording moves."
        facts={[
          "Set it once for a tailoring run, or humanize a single point again in the review.",
          "Higher levels match more keywords and can read more mechanical. The choice is yours.",
        ]}
        visual={<HumanizeDemo />}
      />

      <section id="builder" aria-labelledby="builder-heading" className="scroll-mt-[68px] bg-[var(--mist)] py-[var(--section)]">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter md:grid-cols-2 md:items-end lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:gap-[var(--columns)]">
          <SectionHead
            id="builder-heading"
            eyebrow="Build"
            title="Builder and templates"
            lead={`${RESUME_TEMPLATES.length} templates: ${studentTemplates} for students, education first, and ${proTemplates} for working professionals. Every one exports to a PDF that software can read top to bottom.`}
          />
          <Reveal delay={0.1}>
            <Facts
              items={[
                "Build section by section, or upload a PDF and KripaX reads it into the fields.",
                "Fonts in familiar résumé styles, with spacing and type size you can adjust.",
                "A page meter counts the pages of the real PDF as you edit.",
                "Write summary drafts a summary from your own experience.",
              ]}
            />
          </Reveal>
        </div>
        <div className="mt-[40px] lg:mt-[64px]">
          <TemplateStrip />
        </div>
        <p className={`${EXAMPLE_TAG} mx-auto mt-md max-w-[var(--page)] px-gutter text-[var(--slate-2)]`}>The actual templates</p>
      </section>

      <Feature
        id="ats-checker"
        eyebrow="Check"
        title="ATS Checker: upload a résumé, see its score"
        text="Upload any résumé PDF, or pick one saved in KripaX, and see how well it reads and shows results: a score out of 100, split into five areas. Premium adds the full report, with the lines to fix. An uploaded file isn't stored."
        facts={[
          "The full report puts what an ATS would lose first: missing dates, two columns, headings it doesn't know.",
          "Fixed rules, no AI: the same file always gets the same score.",
          "From the score, go straight on to tailoring that résumé to a job.",
          <Link key="more" href="/ats-checker" className="text-[var(--blue)] underline-offset-2 hover:underline">
            Everything the ATS Checker looks at
          </Link>,
        ]}
        visual={<AtsScoreCard />}
      />

      <Feature
        id="ats-check"
        tone="mist"
        flip
        eyebrow="Check"
        title="The ATS check reads your PDF the way software does"
        text="Before you send it, KripaX reads the exact PDF you will export and names what an ATS would lose, on every plan: contact details that didn't come out, headings that ran into other lines, characters that broke on the way."
        facts={[
          "It checks the real export, not a preview, so what you see is what a parser gets.",
          "Findings name the section they are about, such as a job without a start date.",
          "Premium adds the writing points, such as buzzwords in place of what was done, and the text an ATS reads.",
          "Templates with a photo are flagged for job portals that don't expect one.",
        ]}
        visual={<AtsCheckCard />}
      />

      <Feature
        id="cover-letters"
        eyebrow="Write"
        title="Cover letters from the résumé you sent"
        text="A cover letter is drafted from the résumé saved for the job and the job description itself, so the letter and the résumé tell the same story. It is kept with the job, ready to edit."
        facts={[
          "One click from the review once the résumé is saved to the job.",
          "A letter that already exists for the job is opened, not written again.",
        ]}
        visual={
          <PhotoWithCard photo={{ src: "/photos/writing-by-hand.jpg", alt: "A hand writing on a lined page", position: "60% 20%" }}>
            <CoverLetterCard />
          </PhotoWithCard>
        }
      />

      <section aria-labelledby="prepare-heading" className="bg-[var(--ink)] text-white">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
          <SectionHead
            dark
            id="prepare-heading"
            eyebrow="Prepare and track"
            title="From application to interview."
            lead="The résumé you send is the script the interview follows. KripaX prepares you for it, and keeps track of where every application stands."
          />
          <div className="mt-[40px] grid gap-[44px] lg:mt-[64px] lg:grid-cols-3 lg:gap-lg">
            <DarkFeature
              id="interview"
              name="Interview prep"
              text="Up to 15 questions a set, written from the job and your résumé: where you match and where you have gaps. Each comes with how to answer it and the follow-up an interviewer would ask next. Part of Premium."
            >
              <QuestionCard />
            </DarkFeature>
            <DarkFeature
              id="tracking"
              name="Job tracking"
              text="Every saved job carries its status, from Not Applied through Interview and Final Round to Offer, Accepted or Rejected. Move one to Interview and Premium offers to prepare you."
            >
              <TrackingDemo />
            </DarkFeature>
            <DarkFeature
              id="learning"
              name="Learning Path"
              text="Skills a job asks for that your résumé doesn't show are kept as a plan, with the job they came from. Mark each one as you learn it."
            >
              <LearningCard />
            </DarkFeature>
          </div>
        </div>
      </section>

      <section aria-labelledby="dashboard-heading" className="bg-white">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter py-[var(--section)] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-center md:gap-[var(--columns)]">
          <SectionHead
            id="dashboard-heading"
            eyebrow="Keep track"
            title="Your search, at a glance."
            lead="The dashboard keeps the numbers that matter in one place, and your profile holds the master copy every tailored résumé starts from."
          />
          <Reveal delay={0.1}>
            <ExampleCard title="Dashboard">
              <div className="grid grid-cols-2 gap-sm">
                {[
                  { label: "Profile Health", value: "86%" },
                  { label: "Active Applications", value: "7" },
                  { label: "Interview Readiness", value: "60%" },
                  { label: "Resumes Made", value: "12" },
                ].map((m) => (
                  <div key={m.label} className="rounded-[8px] bg-[var(--mist)] p-md">
                    <p className="text-[12px] text-[var(--slate)] sm:text-[13px]">{m.label}</p>
                    <p className={`${FIGURE} mt-xs text-[24px] font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]`}>{m.value}</p>
                  </div>
                ))}
              </div>
            </ExampleCard>
          </Reveal>
        </div>
      </section>

      <FinalCta />
      <NextPage href="/accuracy" label="Next" title="How KripaX keeps your résumé true" />
    </SitePage>
  );
}

/** Nine features as a grid of jumps into the page. Three across on phones too, compressed. */
function FeatureIndex() {
  return (
    <Reveal delay={0.15}>
      <ul className="grid grid-cols-3 gap-xs sm:gap-sm">
        {INDEX.map(({ id, name, line, icon: Glyph }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="group flex h-full flex-col gap-sm rounded-[10px] bg-white p-sm shadow-[0_0_0_1px_var(--line)] transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_var(--ink),0_20px_40px_-28px_rgba(0,0,0,0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] sm:p-lg"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--blue-soft)] text-[var(--blue)] transition-colors duration-300 group-hover:bg-[var(--blue)] group-hover:text-white sm:h-10 sm:w-10">
                <Glyph size={18} weight="bold" aria-hidden />
              </span>
              <span className="text-[13px] font-semibold leading-[1.25] text-[var(--ink)] sm:text-[17px]">{name}</span>
              <span className="hidden text-[14px] leading-[1.45] text-[var(--slate)] sm:block">{line}</span>
            </a>
          </li>
        ))}
      </ul>
    </Reveal>
  );
}

function Feature({
  id,
  eyebrow,
  title,
  text,
  facts,
  visual,
  flip = false,
  tone = "white",
}: {
  id: string;
  eyebrow: string;
  title: string;
  text: string;
  facts: ReactNode[];
  visual: ReactNode;
  flip?: boolean;
  tone?: "white" | "mist";
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={`scroll-mt-[68px] ${tone === "mist" ? "bg-[var(--mist)]" : "bg-white"}`}
    >
      <div className="mx-auto grid max-w-[var(--page)] items-center gap-xl px-gutter py-[var(--section)] md:grid-cols-2 md:gap-[var(--columns)]">
        <Reveal className={flip ? "md:order-2" : ""}>
          <p className={`${EYEBROW} text-[var(--blue)]`}>{eyebrow}</p>
          <h2 id={`${id}-heading`} className={`${H3} mt-sm max-w-[20ch] text-[var(--ink)] lg:text-[clamp(28px,3vw,40px)]`}>
            {title}
          </h2>
          <p className="mt-md max-w-[34rem] text-[16px] leading-[1.65] text-[var(--slate)] lg:text-[17px]">{text}</p>
          <Facts items={facts} />
        </Reveal>
        <Reveal delay={0.1} className={flip ? "md:order-1" : ""}>
          {visual}
        </Reveal>
      </div>
    </section>
  );
}

function DarkFeature({ id, name, text, children }: { id: string; name: string; text: string; children: ReactNode }) {
  return (
    <Reveal>
      {/* Tablets: the words beside the card, as the sections above. */}
      <div id={id} className="flex scroll-mt-[96px] flex-col gap-md md:max-lg:grid md:max-lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:max-lg:items-center md:max-lg:gap-[var(--columns)]">
        <div>
          <h3 className="text-[20px] font-semibold tracking-[-0.01em] text-white">{name}</h3>
          <p className="mt-[6px] text-[15px] leading-[1.6] text-[#b5b5b5]">{text}</p>
        </div>
        {children}
      </div>
    </Reveal>
  );
}
