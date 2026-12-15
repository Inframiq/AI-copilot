import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, FileMagnifyingGlass, Hash, Repeat, Ruler } from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import { FlaggedDemo } from "@/components/marketing/FlaggedDemo";
import { FinalCta } from "@/components/marketing/FinalCta";
import { Reveal } from "@/components/marketing/Reveal";
import { DISPLAY_FONT, EYEBROW } from "@/components/marketing/cta";
import { Facts, NextPage, PageHero, SectionHead, SitePage } from "@/components/marketing/site/kit";
import { RequirementsCard } from "@/components/marketing/site/examples";
import { blogPath } from "@/lib/blog/posts";

export const metadata: Metadata = {
  title: "Accuracy - Truthful Resume Tailoring With Nothing Invented",
  description:
    "How KripaX keeps a tailored resume true: rewrites beside your original, numbers only from you, and unsupported claims switched off until you choose.",
  alternates: { canonical: "/accuracy" },
};

const RULES: { title: string; text: string }[] = [
  {
    title: "Your original is always one click away.",
    text: "Every suggestion sits next to the words you wrote, with Keep original beside it. Turning a rewrite off puts your wording back.",
  },
  {
    title: "Numbers come from you.",
    text: "KripaX never invents a figure. A point without one gets a question, and when you type the real number it is fitted into the point.",
  },
  {
    title: "Unsupported claims start switched off.",
    text: "A figure or skill your résumé doesn't support is flagged, and the suggestion carrying it stays off unless you turn it on.",
  },
  {
    title: "Skills go on with your say.",
    text: "Auto-select adds skills your résumé already backs. Any it suggests that your résumé doesn't show wait for your tick.",
  },
  {
    title: "Nothing syncs behind your back.",
    text: "When your profile and a résumé differ, KripaX shows you the difference and you decide. Tailoring never changes your master copy.",
  },
  {
    title: "Tailoring shouldn't lower your match.",
    text: "A suggested change that would lower the job match estimate starts switched off, so accepting the defaults never costs you coverage.",
  },
];

const CHECKS: { icon: Icon; name: string; text: string }[] = [
  {
    icon: FileMagnifyingGlass,
    name: "The ATS check",
    text: "Reads the text out of the PDF you will export and lists what a parser could miss.",
  },
  { icon: Hash, name: "Numbers", text: "Asks for the real figure on every point that has none, instead of guessing one." },
  { icon: Repeat, name: "Repetition", text: "Flags opening verbs and phrases used too often, such as one verb starting two points in the same job." },
  { icon: Ruler, name: "Length", text: "Counts the pages of the real PDF and names the fixes that actually shorten it." },
];

export default function AccuracyPage() {
  return (
    <SitePage>
      <PageHero
        eyebrow="Accuracy"
        title={
          <>
            <span className="block">Your experience.</span>
            <span className="block">Your facts.</span>
            <span className="block text-[var(--blue)]">Your story.</span>
          </>
        }
        lead="Tailoring rewords what you did. It never decides what you did. These are the rules KripaX keeps so that every line you send is one you can stand behind."
        secondary={{ href: "/how-it-works", label: "How it works" }}
        photo={{ src: "/photos/pen-on-notebook.jpg", alt: "A blue pen resting on an open, blank notebook", position: "12% 50%" }}
      />

      <section aria-labelledby="rules-heading" className="border-t border-[var(--line)] bg-white">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
          <SectionHead id="rules-heading" eyebrow="The rules" title="Six rules every suggestion follows." />
          <ol className="mt-[40px] lg:mt-[64px] grid gap-px overflow-hidden rounded-[14px] bg-[var(--line)] shadow-[0_0_0_1px_var(--line)] md:grid-cols-2 lg:grid-cols-3">
            {RULES.map((r, i) => (
              <li key={r.title} className="bg-white">
                <Reveal delay={(i % 3) * 0.06} className="flex h-full flex-col p-lg sm:p-xl">
                  <span className={`${DISPLAY_FONT} text-[22px] font-semibold leading-none text-[var(--blue)] sm:text-[24px]`}>{i + 1}</span>
                  <h3 className={`${DISPLAY_FONT} mt-md text-[22px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)] sm:text-[24px]`}>
                    {r.title}
                  </h3>
                  <p className="mt-sm text-[15px] leading-[1.6] text-[var(--slate)] sm:text-[16px]">{r.text}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="demo-heading" className="border-t border-[var(--line)] bg-white">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter py-[var(--section)] md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:items-center md:gap-[var(--columns)]">
          <SectionHead
            id="demo-heading"
            eyebrow="Try it"
            title="One suggestion, one invented number."
            lead="Here the suggestion adds a figure your original never had. Type the real one, or keep your wording: the made-up number never reaches the page on its own."
          />
          <Reveal delay={0.1}>
            <FlaggedDemo />
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="estimate-heading" className="bg-[var(--ink)] text-white">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter py-[var(--section)] md:grid-cols-2 md:items-center md:gap-[var(--columns)]">
          <div>
            <SectionHead
              dark
              id="estimate-heading"
              eyebrow="The job match estimate"
              title="A number that says what it is."
              lead="The estimate is KripaX's own measure of how much of a job your résumé covers. It is not a score from any applicant tracking system, and it is not a prediction of your chances."
            />
            <Reveal delay={0.05}>
              <Facts
                dark
                items={[
                  "It reads the job's requirements and weighs each one High, Medium or Low from the job's own wording.",
                  "It checks each against your résumé: shown, shown in other words, or not shown.",
                  "Every point you keep moves it, shown to one decimal, so you can see what each choice does.",
                  "A requirement you haven't met stays a gap. Covering it is your decision, never a rewrite's.",
                  <>
                    The{" "}
                    <Link href="/ats-checker" className="text-white underline underline-offset-4 hover:no-underline">ATS Checker</Link>{" "}
                    score is separate: how well the résumé reads and shows results, from fixed rules, with no job involved. It is KripaX&apos;s own too.
                  </>,
                ]}
              />
            </Reveal>
          </div>
          <Reveal delay={0.1}>
            <RequirementsCard dark />
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="checks-heading" className="bg-white">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
          <SectionHead
            id="checks-heading"
            eyebrow="Checks"
            title="What KripaX checks before you send."
            lead="The four things résumé readers trip over most, checked on the résumé you are about to export."
          />
          <ul className="mt-[36px] lg:mt-[56px] grid grid-cols-2 gap-sm lg:grid-cols-4 lg:gap-md">
            {CHECKS.map(({ icon: Glyph, name, text }, i) => (
              <li key={name}>
                <Reveal delay={i * 0.06} className="h-full">
                  <div className="flex h-full flex-col gap-sm rounded-[12px] bg-[var(--mist)] p-md sm:p-lg">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--blue)] shadow-[0_0_0_1px_var(--line)]">
                      <Glyph size={20} weight="bold" aria-hidden />
                    </span>
                    <h3 className="text-[16px] font-semibold text-[var(--ink)] sm:text-[18px]">{name}</h3>
                    <p className="text-[13px] leading-[1.55] text-[var(--slate)] sm:text-[15px]">{text}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="limits-heading" className="border-t border-[var(--line)] bg-white">
        <div className="mx-auto grid max-w-[var(--page)] gap-xl px-gutter py-[var(--section)] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-[var(--columns)]">
          <div className="flex flex-col gap-xl">
            <SectionHead
              id="limits-heading"
              eyebrow="Where it stops"
              title="What a tool can't do for you."
              lead="Being clear about the limits is part of being accurate."
            />
            <div className="relative aspect-[3/2] overflow-hidden rounded-[18px] bg-[#e6e6e6] md:aspect-auto md:min-h-[240px] md:flex-1 lg:min-h-[300px]">
              <Image
                src="/photos/checking-a-page.jpg"
                alt="A hand with a red pencil going over a written page"
                fill
                sizes="(min-width: 1680px) 590px, (min-width: 1240px) 506px, (min-width: 768px) 42vw, 100vw"
                className="object-cover object-[30%_40%]"
              />
            </div>
          </div>
          <Reveal delay={0.1}>
            <Facts
              items={[
                "Checks catch a lot, not everything. Read the finished résumé before you send it.",
                "KripaX can't confirm what you type. A figure you enter is yours to stand behind.",
                "AI wording can miss the emphasis you would choose, which is why every suggestion is shown beside your original before you save.",
                "Interviewers ask about what the résumé claims. Prepare for each line as if you will be asked about it, because you may be.",
              ]}
            />
            <Link
              href={blogPath("how-to-build-a-modern-resume")}
              className="group mt-xl flex items-center justify-between gap-md rounded-[12px] bg-[var(--mist)] p-md transition-colors hover:bg-[#efefef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] sm:p-lg"
            >
              <span>
                <span className={`${EYEBROW} block text-[var(--slate-2)]`}>From the blog</span>
                <span className="mt-xs block text-[16px] font-semibold leading-[1.35] text-[var(--ink)] group-hover:text-[var(--blue)] sm:text-[18px]">
                  How a modern resume should actually be built, and why the truth holds up in the interview
                </span>
              </span>
              <ArrowRight size={20} weight="bold" className="shrink-0 text-[var(--ink)] transition-transform group-hover:translate-x-1" />
            </Link>
          </Reveal>
        </div>
      </section>

      <FinalCta />
      <NextPage href="/pricing" label="Next" title="Plans and pricing" />
    </SitePage>
  );
}
