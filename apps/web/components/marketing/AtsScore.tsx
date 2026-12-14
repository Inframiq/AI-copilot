import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { PRICING } from "@/lib/pricing";
import { EYEBROW, H2, LEAD } from "./cta";
import { Reveal } from "./Reveal";
import { Facts } from "./site/kit";
import { AtsScoreCard } from "./site/examples";

/** The ATS Checker: the quickest way in, before any job is involved. */
export function AtsScore() {
  return (
    <section id="ats-checker" className="scroll-mt-[68px] bg-[var(--mist)]">
      <div className="mx-auto grid max-w-[1240px] gap-[56px] px-gutter py-[96px] sm:py-[128px] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-[80px]">
        <Reveal>
          <p className={`${EYEBROW} text-[var(--blue)]`}>ATS Checker</p>
          <h2 className={`${H2} mt-md text-[var(--ink)]`}>First, can software read your résumé?</h2>
          <p className={`${LEAD} mt-lg text-[var(--slate)]`}>
            Upload the one you have and see its ATS score, in five areas. Premium adds what to fix first and the exact text a parser
            gets. Then tailor it to a job from there.
          </p>
          <Facts
            items={[
              `${PRICING.costs.atsCheck} of the Free plan's ${PRICING.freeCredits} credits a check, and the file isn't stored.`,
              "In the full report, what an ATS would lose comes first, with the line it is on.",
              "KripaX's own score. Employers don't see it.",
            ]}
          />
          <Link href="/ats-checker" className="group mt-lg inline-flex items-center gap-xs text-[15px] font-semibold text-[var(--ink)] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]">
            What it checks
            <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        </Reveal>
        <Reveal delay={0.1}>
          <AtsScoreCard />
        </Reveal>
      </div>
    </section>
  );
}
