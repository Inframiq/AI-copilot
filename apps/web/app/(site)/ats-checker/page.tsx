import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { FinalCta } from "@/components/marketing/FinalCta";
import { Reveal } from "@/components/marketing/Reveal";
import { DISPLAY_FONT } from "@/components/marketing/cta";
import { NextPage, PageHero, PhotoWithCard, Questions, SectionHead, SitePage } from "@/components/marketing/site/kit";
import { AtsCheckCard, AtsScoreCard } from "@/components/marketing/site/examples";
import { blogPath } from "@/lib/blog/posts";
import { PRICING } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "ATS Resume Checker - Your Score and What to Fix",
  description:
    "See how an ATS reads your resume: a score out of 100 in five areas. Premium adds what to fix first, with the line quoted, and the text a parser gets.",
  alternates: { canonical: "/ats-checker" },
};

const STEPS = [
  { name: "Upload", text: "A PDF from your device, or a résumé already in KripaX." },
  { name: "See the score", text: "Out of 100, in five areas, with how much there is to fix." },
  { name: "Fix or tailor", text: "Fix it in the Builder, or paste a job and tailor it." },
];

/** The checks in apps/api/app/services/ats_report.py, in plain words. A test
 * keeps the area names the same as the app's. */
const AREAS = [
  {
    name: "Can it be read",
    line: "What software can't read, nobody finds.",
    checks: [
      "Text that can be selected, not a scan or a picture",
      "Your name on the first line, email and phone at the top",
      "Section headings a parser knows",
      "A month and year on every job and degree",
      "Links written out, no broken characters",
    ],
  },
  {
    name: "Format",
    line: "Layouts that scramble on the way in.",
    checks: ["One column", "No photo or pictures", "No hidden text", "Type large enough to read", "A file name and size job portals accept"],
  },
  {
    name: "Impact",
    line: "Close to half of the score: what the work achieved, not only what it was.",
    checks: [
      "Points that say what came of the work",
      "Numbers that measure it, not a year, a version or a grade",
      "Strong, varied opening verbs, no \"responsible for\"",
      "Enough points to judge the work by",
    ],
  },
  {
    name: "Writing",
    line: "Small things that read as careless.",
    checks: ["No common spelling mistakes", "Active voice, no \"I\" or \"my\"", "No buzzwords or empty claims, no skill listed over and over", "Degrees written in full, grades with their scale"],
  },
  {
    name: "Length and sections",
    line: "Everything expected, nothing extra.",
    checks: ["Summary, skills and education present", "A summary and skills list that say enough", "Two pages at most, one for a student or fresher", "Points of one or two lines"],
  },
];

const FIXES: { what: string; before: string; after: string; why: string }[] = [
  { what: "Dates", before: "Summer 2022", after: "Jun 2022 - Aug 2022", why: "Years of experience are worked out from months and years." },
  { what: "Headings", before: "My Journey", after: "Experience", why: "A parser files what follows under the heading it recognises." },
  { what: "Degrees", before: "B.Tech, CSE", after: "Bachelor of Technology (B.Tech), Computer Science", why: "A search may use either form." },
  { what: "Links", before: "LinkedIn", after: "linkedin.com/in/priya-sharma", why: "A link behind a word can be lost when only the text is kept." },
];

const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: "\"Every ATS gives you a score.\"",
    truth: "No applicant tracking system sends candidates a score like this one. Any checker's number, KripaX's included, is its own.",
  },
  {
    myth: "\"Software rejects most résumés on its own.\"",
    truth: "The figures quoted for it don't trace back to a study. The common problem is quieter: details misread, so a recruiter's search doesn't find you.",
  },
  {
    myth: "\"Hide the keywords in white text.\"",
    truth: "A parser reads hidden text as plainly as the rest, so whoever opens the parsed résumé sees it. The checker flags it.",
  },
  {
    myth: "\"A high score gets the interview.\"",
    truth: "It means the résumé can be read and shows results. Whether it fits the job is a separate question, and the one tailoring answers.",
  },
];

const FAQ = [
  {
    q: "Is the ATS Checker free?",
    a: `The Free plan covers it: a check uses ${PRICING.costs.atsCheck} credits, and the plan starts with ${PRICING.freeCredits}. Tailoring the résumé afterwards uses ${PRICING.costs.tailor}, and the cost is shown before you start.`,
  },
  {
    q: "What do I see on the Free plan?",
    a: "The score out of 100, the marks for each of the five areas, and how many things there are to fix. Premium adds the full report: each fix with the line it is on, every check that passed, and the text an ATS reads. Upgrade from a score and its report opens without a second charge.",
  },
  {
    q: "Why do I need an account?",
    a: "So the résumé stays private to you, and so you can go on from the score to fixing or tailoring it. Sign-in is with Google.",
  },
  {
    q: "Is my file stored?",
    a: "No. A file you check is read for its text and dropped. It is saved to your account only if you go on to tailor it or open it in the Builder.",
  },
  {
    q: "Which files can I check?",
    a: "A PDF of up to 10 MB. If yours is a Word file, save it as a PDF first: that is the version to check, and usually the one to send.",
  },
  {
    q: "Does AI decide the score?",
    a: "No. It comes from fixed rules, so the same file always gets the same score and every mark lost has a reason you can read.",
  },
  {
    q: "What is a good score?",
    a: "90 and up means it reads cleanly and most of its points show a result. From 75 it is good, with a few things to improve. Below that, start with what is listed under Fix first, then add results to the points.",
  },
  {
    q: "How is it different from the job match estimate?",
    a: (
      <>
        The ATS score is about the résumé on its own: can it be read, and does it show what the work achieved. The job match estimate compares it with one
        job&apos;s requirements.{" "}
        <Link href="/accuracy" className="text-[var(--blue)] underline-offset-2 hover:underline">Accuracy</Link> explains that one.
      </>
    ),
  },
];

export default function AtsCheckerPage() {
  return (
    <SitePage>
      <PageHero
        eyebrow="ATS Checker"
        title={
          <>
            See your résumé <span className="text-[var(--blue)]">the way an ATS does.</span>
          </>
        }
        lead={`Upload it and get a score out of 100, in five areas. A check uses ${PRICING.costs.atsCheck} of the Free plan's ${PRICING.freeCredits} credits, and the file isn't stored. Premium opens the full report: what to fix first, and the exact text a parser reads.`}
        secondary={{ href: "#checks", label: "What it checks" }}
        photo={{ src: "/photos/stack-of-paper.jpg", alt: "The corner of a tall stack of paper", position: "72% 55%" }}
      >
        <div className="grid gap-xl md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-center md:gap-[var(--columns)]">
          <Reveal delay={0.1}>
            <AtsScoreCard />
          </Reveal>
          {/* Phones: the three steps stay side by side. */}
          <ol className="grid grid-cols-3 gap-sm md:grid-cols-1 md:gap-0">
            {STEPS.map((s, i) => (
              <li key={s.name} className="border-t border-[var(--line)] pt-sm md:flex md:gap-md md:py-md lg:gap-lg lg:py-lg">
                <span className={`${DISPLAY_FONT} text-[15px] font-semibold leading-[1.2] text-[var(--blue)] sm:text-[20px] lg:text-[24px]`}>{i + 1}</span>
                <span className="block">
                  <span className={`${DISPLAY_FONT} mt-xs block text-[15px] font-semibold leading-[1.2] tracking-[-0.01em] text-[var(--ink)] sm:text-[20px] md:mt-0 lg:text-[24px]`}>
                    {s.name}
                  </span>
                  <span className="mt-xs block text-[12px] leading-[1.5] text-[var(--slate)] sm:text-[15px] lg:text-[16px]">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </PageHero>

      <section id="checks" aria-labelledby="checks-heading" className="scroll-mt-[68px] border-t border-[var(--line)] bg-white">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
          <SectionHead
            id="checks-heading"
            eyebrow="What it checks"
            title="Five areas, one score."
            lead="The five add up to the score. A tidy page isn't enough: what the work achieved counts most, and anything an ATS would lose costs extra."
          />
          <ul className="mt-[36px] lg:mt-[56px] border-b border-[var(--line)]">
            {AREAS.map((a) => (
              <li key={a.name} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-md border-t border-[var(--line)] py-lg sm:gap-[48px] sm:py-xl">
                <div>
                  <h3 className={`${DISPLAY_FONT} text-[18px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]`}>{a.name}</h3>
                  <p className="mt-xs text-[13px] leading-[1.5] text-[var(--slate)] sm:mt-sm sm:text-[16px]">{a.line}</p>
                </div>
                <ul className="grid gap-x-lg gap-y-xs text-[14px] leading-[1.5] text-[var(--ink-2)] sm:text-[16px] lg:grid-cols-2">
                  {a.checks.map((c) => (
                    <li key={c} className="flex gap-sm">
                      <span aria-hidden className="mt-[8px] h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--blue)] sm:mt-[10px]" />
                      {c}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="fixes-heading" className="bg-[var(--mist)]">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
          <SectionHead id="fixes-heading" eyebrow="Common fixes" title="Small changes software notices." />
          <ul className="mt-[36px] lg:mt-[56px] grid gap-sm md:grid-cols-2 md:gap-md">
            {FIXES.map((f, i) => (
              <li key={f.what}>
                <Reveal delay={(i % 2) * 0.06} className="h-full">
                  <div className="h-full rounded-[12px] bg-white p-md shadow-[0_0_0_1px_rgba(0,0,0,0.06)] sm:p-lg">
                    <h3 className="text-[15px] font-semibold text-[var(--ink)] sm:text-[17px]">{f.what}</h3>
                    <dl className="mt-md grid grid-cols-2 gap-sm text-[13px] leading-[1.5] sm:text-[15px]">
                      <div className="min-w-0 rounded-[8px] bg-[var(--mist)] p-sm">
                        <dt className="text-[12px] font-medium text-[var(--slate)]">Before</dt>
                        <dd className="mt-xs break-words text-[var(--slate)]">{f.before}</dd>
                      </div>
                      <div className="min-w-0 rounded-[8px] bg-[var(--blue-soft)] p-sm">
                        <dt className="text-[12px] font-medium text-[var(--blue)]">After</dt>
                        <dd className="mt-xs break-words text-[var(--ink)]">{f.after}</dd>
                      </div>
                    </dl>
                    <p className="mt-md text-[14px] leading-[1.55] text-[var(--slate)] sm:text-[15px]">{f.why}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="reads-heading" className="bg-white">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter py-[var(--section)] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-center md:gap-[var(--columns)]">
          <SectionHead
            id="reads-heading"
            eyebrow="What an ATS reads"
            title="The page is for people. The text is for software."
            lead="The full report, part of Premium, shows the text inside your PDF in the order software reads it. If it doesn't read top to bottom like the page does, neither will the copy a recruiter searches."
          />
          <Reveal delay={0.1}>
            <PhotoWithCard photo={{ src: "/photos/holding-a-page.jpg", alt: "A person holding a printed page over a desk", position: "60% 40%" }}>
              <AtsCheckCard />
            </PhotoWithCard>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="myths-heading" className="bg-[var(--ink)] text-white">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
          <SectionHead dark id="myths-heading" eyebrow="ATS myths" title="What a score can't tell you." />
          <ul className="mt-[36px] lg:mt-[56px] border-b border-[var(--ink-line)]">
            {MYTHS.map((m) => (
              <li key={m.myth} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-md border-t border-[var(--ink-line)] py-lg sm:gap-[48px]">
                <h3 className={`${DISPLAY_FONT} text-[16px] font-semibold leading-[1.25] tracking-[-0.015em] sm:text-[24px]`}>{m.myth}</h3>
                <p className="text-[14px] leading-[1.6] text-[#b5b5b5] sm:text-[17px]">{m.truth}</p>
              </li>
            ))}
          </ul>
          <Link
            href={blogPath("how-to-build-a-modern-resume")}
            className="group mt-xl inline-flex min-h-[32px] items-center gap-xs text-[15px] font-semibold text-white underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-on-dark)]"
          >
            The research, with sources
            <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        </div>
      </section>

      <section aria-labelledby="faq-heading" className="bg-white">
        <div className="mx-auto max-w-[var(--read)] px-gutter py-[var(--section)]">
          <SectionHead id="faq-heading" eyebrow="Questions" title="Before you upload." />
          <Questions items={FAQ} />
        </div>
      </section>

      <FinalCta />
      <NextPage href="/how-it-works" label="Next" title="From the score to the interview" />
    </SitePage>
  );
}
