import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Transformation } from "@/components/marketing/Transformation";
import { FinalCta } from "@/components/marketing/FinalCta";
import { Reveal } from "@/components/marketing/Reveal";
import { DISPLAY_FONT, FIGURE, H3, LABEL } from "@/components/marketing/cta";
import { Facts, NextPage, PageHero, PhotoWithCard, Questions, SectionHead, SitePage } from "@/components/marketing/site/kit";
import {
  AtsCheckCard,
  RequirementsCard,
  ReviewCard,
  SaveExportCard,
  StatusCard,
  UploadCard,
} from "@/components/marketing/site/examples";
import { PRICING } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "How It Works - Tailor a Resume to a Job, Step by Step",
  description:
    "How KripaX works: upload or build your resume, analyze the job, review rewrites in the job's language, check the PDF and prepare for the interview.",
  alternates: { canonical: "/how-it-works" },
};

const C = PRICING.costs;
const credits = (n: number) => `${n} credit${n === 1 ? "" : "s"}`;

interface Step {
  id: string;
  short: string;
  title: string;
  text: string;
  facts: ReactNode[];
  cost: string;
  visual: ReactNode;
}

const STEPS: Step[] = [
  {
    id: "start",
    short: "Start",
    title: "Start with the experience you have",
    text: "Upload your résumé as a PDF and KripaX reads it into sections you can edit, or build one from scratch in the Builder. Your profile keeps the master copy that every tailored version starts from.",
    facts: [
      "Contact, experience, projects, education and skills are read into their own fields.",
      "Profile Health shows how complete your profile is: contact details, jobs with dates and points, education and skills.",
      <>
        Not sure about the résumé you have? The{" "}
        <Link href="/ats-checker" className="text-[var(--blue)] underline-offset-2 hover:underline">ATS Checker</Link>{" "}
        scores it out of 100, and Premium shows what to fix first.
      </>,
    ],
    cost: `Reading a PDF: ${credits(C.parseResume)}. An ATS Checker score: ${credits(C.atsCheck)}. Building by hand: free.`,
    visual: <UploadCard />,
  },
  {
    id: "analyze",
    short: "Analyze",
    title: "Read the job before you write a word",
    text: "Paste the job description into the JD Analyzer. KripaX lists what the job asks for, how much each requirement matters, and whether your résumé already shows it, shows it in other words, or doesn't show it yet.",
    facts: [
      "Requirements are weighted High, Medium or Low from the job's own wording.",
      "Each analysis is saved under the name you give it, with the job.",
      "Running the same job against the same résumé again is served from the saved result.",
    ],
    cost: `${credits(C.analyze)} per analysis. A repeat of the same job and résumé is free.`,
    visual: <RequirementsCard />,
  },
  {
    id: "tailor",
    short: "Tailor",
    title: "Review every rewrite beside your own words",
    text: "Tailoring rewords points you already wrote in the job's language. Each one arrives beside your original with its own switch, so you use the rewrite, keep your wording, or edit it.",
    facts: [
      "The Humanize level sets how closely rewrites follow the job's exact keywords.",
      "Points without a number get a question; type the real figure and it is fitted in.",
      "The job match estimate moves with every point you keep, to one decimal.",
    ],
    cost: `${credits(C.tailor)} per tailoring run. Rewriting a single point: ${credits(C.rewriteBullet)}.`,
    visual: <ReviewCard />,
  },
  {
    id: "check",
    short: "Check",
    title: "Format it, then read it the way software does",
    text: "Pick a template, font and spacing, and watch the page count as you go. The ATS check reads the exact PDF you will send and names what an ATS would lose, such as contact details that didn't come out or a job without a start date.",
    facts: [
      "Templates for students and for working professionals, all exported to PDF.",
      "The page meter counts pages of the real PDF, not an estimate.",
      "Repeated opening verbs inside a job are flagged before you export.",
    ],
    cost: `Formatting, and what an ATS would lose: free. An ATS score: ${credits(C.atsCheck)}. Writing points and the text an ATS reads: Premium.`,
    visual: <AtsCheckCard />,
  },
  {
    id: "save",
    short: "Save",
    title: "Save it to the job and send it",
    text: "Save to JD keeps the tailored résumé with the job it was written for, then export the PDF. The cover letter is drafted from that same résumé and the job description, one click away.",
    facts: [
      "Every tailored copy stays attached to its job, so nothing gets mixed up.",
      "A letter that already exists for the job is opened, not written again.",
      "Your master copy in the profile is never changed by tailoring.",
    ],
    cost: `Export: free. Cover letter: ${credits(C.coverLetter)}.`,
    visual: <SaveExportCard />,
  },
  {
    id: "prepare",
    short: "Prepare",
    title: "Prepare for the questions your résumé invites",
    text: "Ask for interview questions and KripaX writes them from the job and the résumé you sent, each with how to answer it and the follow-up an interviewer would ask next. Track every job's status as it moves.",
    facts: [
      "Up to 15 questions a set, from where you match and where you have gaps.",
      "Ask for a follow-up's answer, in words you can say, and get the next follow-up with it.",
      "Skills the job wants that your résumé doesn't show are kept as a Learning Path.",
    ],
    cost: `Interview prep is part of Premium. Questions: ${credits(C.prepQuestions)} a set. A follow-up answer: ${credits(C.followupAnswer)}. Tracking: free.`,
    visual: (
      <PhotoWithCard photo={{ src: "/photos/preparing-at-a-laptop.jpg", alt: "A person in a suit reading from a laptop at an office desk", position: "62% 30%" }}>
        <StatusCard />
      </PhotoWithCard>
    ),
  },
];

const COSTS: { action: string; credits: number }[] = [
  { action: "Analyze a job description", credits: C.analyze },
  { action: "Read an uploaded PDF résumé", credits: C.parseResume },
  { action: "Rewrite a single point", credits: C.rewriteBullet },
  { action: "Check a résumé's ATS score", credits: C.atsCheck },
  { action: "Write a summary", credits: C.writeSummary },
  { action: "Write a cover letter", credits: C.coverLetter },
  { action: "Answer an interview follow-up (Premium)", credits: C.followupAnswer },
  { action: "A set of interview questions (Premium)", credits: C.prepQuestions },
  { action: "Tailor a résumé to a job", credits: C.tailor },
  { action: "Improve a résumé without a job", credits: C.improveResume },
];

const FAQ = [
  {
    q: "Do I need a résumé to start?",
    a: "No. Build one in the Builder, section by section, or upload the PDF you already have and KripaX reads it into editable sections.",
  },
  {
    q: "Does KripaX apply to jobs for me?",
    a: "No. KripaX prepares the résumé, the cover letter and the interview questions. You apply on the employer's own site, with the PDF you exported.",
  },
  {
    q: "What happens when the job asks for something I haven't done?",
    a: "It shows as not on your résumé, and tailoring does not claim it for you. If it is a skill you do have, you can add it yourself; if it is one to learn, it goes on your Learning Path.",
  },
  {
    q: "Can I tailor one résumé for several jobs?",
    a: "Yes. Each tailoring run starts from your résumé and is saved with its own job, so every application keeps the version written for it.",
  },
  {
    q: "Is the job match estimate an ATS score?",
    a: (
      <>
        No. It is KripaX&apos;s own measure of how much of the job&apos;s weighted requirements your résumé covers. The{" "}
        <Link href="/ats-checker" className="text-[var(--blue)] underline-offset-2 hover:underline">
          ATS Checker
        </Link>{" "}
        scores something else: how well software can read the résumé, whatever the job. The{" "}
        <Link href="/accuracy" className="text-[var(--blue)] underline-offset-2 hover:underline">
          Accuracy
        </Link>{" "}
        page explains how it works.
      </>
    ),
  },
];

export default function HowItWorksPage() {
  return (
    <SitePage>
      <PageHero
        eyebrow="How it works"
        title={
          <>
            From a job post to the interview, <span className="whitespace-nowrap text-[var(--blue)]">step by step.</span>
          </>
        }
        lead="Bring the résumé you have. KripaX reads the job, rewords your real experience in its language for you to review, and prepares you for the questions that follow."
        secondary={{ href: "/features", label: "See the features" }}
        photo={{ src: "/photos/laptop-by-city-window.jpg", alt: "A person working on a laptop at a counter beside a high window", position: "50% 45%" }}
      >
        <StepRail />
      </PageHero>

      <section aria-label="The six steps" className="border-t border-[var(--line)]">
        {STEPS.map((s, i) => (
          <StepRow key={s.id} step={s} index={i} />
        ))}
      </section>

      <Transformation />

      <section aria-labelledby="credits-heading" className="bg-[var(--mist)]">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter py-[var(--section)] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-[var(--columns)]">
          <SectionHead
            id="credits-heading"
            eyebrow="Credits"
            title="What each step uses."
            lead={
              <>
                Credits are used only when the AI does the work. Building, editing, formatting, exporting and tracking are free.
                The Free plan starts with {PRICING.freeCredits} credits; Premium adds {PRICING.premiumCredits} for{" "}
                {PRICING.premiumDays} days.{" "}
                <Link href="/pricing" className="text-[var(--blue)] underline-offset-2 hover:underline">
                  See pricing
                </Link>
              </>
            }
          />
          <Reveal delay={0.1}>
            <table className="w-full overflow-hidden rounded-[10px] bg-white text-left shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
              <thead>
                <tr className={`${LABEL} text-[var(--slate)]`}>
                  <th scope="col" className="px-md py-sm font-medium sm:px-lg">Action</th>
                  <th scope="col" className="px-md py-sm text-right font-medium sm:px-lg">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                {COSTS.map((c) => (
                  <tr key={c.action}>
                    <td className="px-md py-[14px] text-[15px] text-[var(--ink)] sm:px-lg sm:text-[16px]">{c.action}</td>
                    <td className="px-md py-[14px] text-right sm:px-lg">
                      <span className={`${FIGURE} text-[16px] font-semibold text-[var(--ink)]`}>{c.credits}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="faq-heading" className="bg-white">
        <div className="mx-auto max-w-[var(--read)] px-gutter py-[var(--section)]">
          <SectionHead id="faq-heading" eyebrow="Questions" title="Before you start." />
          <Questions items={FAQ} />
        </div>
      </section>

      <FinalCta />
      <NextPage href="/features" label="Next" title="Every feature, in detail" />
    </SitePage>
  );
}

/** The six steps at a glance, each a jump to its section. Side by side at every width. */
function StepRail() {
  return (
    <Reveal delay={0.15}>
      <ol className="relative grid grid-cols-3 gap-x-sm gap-y-lg lg:grid-cols-6 lg:gap-x-md">
        <span aria-hidden className="absolute left-0 right-0 top-[19px] hidden h-px bg-[var(--line)] lg:block" />
        {STEPS.map((s, i) => (
          <li key={s.id} className="relative">
            <a
              href={`#${s.id}`}
              className="group flex flex-col gap-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue)]"
            >
              <span
                className={`${FIGURE} relative flex h-10 w-10 items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] transition-colors duration-300 group-hover:bg-[var(--blue)] group-hover:text-white group-hover:ring-[var(--blue)]`}
              >
                {i + 1}
              </span>
              <span className="text-[14px] font-semibold text-[var(--ink)] sm:text-[16px]">{s.short}</span>
              <span className="hidden text-[13px] leading-[1.45] text-[var(--slate)] sm:block">{s.title}</span>
            </a>
          </li>
        ))}
      </ol>
    </Reveal>
  );
}

function StepRow({ step, index }: { step: Step; index: number }) {
  const flip = index % 2 === 1;
  return (
    <div id={step.id} className={`scroll-mt-[68px] ${flip ? "bg-[var(--mist)]" : "bg-white"}`}>
      <div className="mx-auto grid max-w-[var(--page)] items-center gap-xl px-gutter py-[var(--section-sm)] lg:max-[1679px]:py-[112px] md:grid-cols-2 md:gap-[var(--columns)]">
        <Reveal className={flip ? "md:order-2" : ""}>
          <p className={`${DISPLAY_FONT} text-[52px] font-semibold leading-none tracking-[-0.05em] text-[var(--blue)] sm:text-[64px] lg:text-[88px]`}>
            {index + 1}
          </p>
          <h2 className={`${H3} mt-md max-w-[22ch] text-[var(--ink)]`}>{step.title}</h2>
          <p className="mt-md max-w-[34rem] text-[16px] leading-[1.65] text-[var(--slate)] lg:text-[17px]">{step.text}</p>
          <Facts items={step.facts} />
          <p className={`${FIGURE} mt-md text-[14px] text-[var(--slate)]`}>{step.cost}</p>
        </Reveal>
        <Reveal delay={0.1} className={flip ? "md:order-1" : ""}>
          {step.visual}
        </Reveal>
      </div>
    </div>
  );
}
