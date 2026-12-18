import { PRICING } from "@/lib/pricing";
import { FIGURE, H2, LEAD } from "./cta";
import { AtsScan } from "./AtsScan";
import { MoreLink } from "./MoreLink";
import { Reveal } from "./Reveal";
import { ATS_EXAMPLE } from "./site/examples";

/** The ATS Checker: the quickest way in, before any job is involved. */
export function AtsScore() {
  const { score, areas } = ATS_EXAMPLE;
  return (
    <section id="ats-checker" className="scroll-mt-[68px] bg-[var(--ink)] text-white">
      <div className="mx-auto grid max-w-[var(--page)] gap-[40px] px-gutter py-[var(--section-sm)] md:grid-cols-2 md:items-center md:gap-[calc(var(--columns)*0.9)]">
        {/* Phones: the score is the picture; the scan joins it from 640px. */}
        <Reveal className="max-md:order-last max-sm:hidden">
          <AtsScan />
        </Reveal>
        <Reveal delay={0.08}>
          <h2 className={`${H2} text-balance lg:text-[clamp(34px,3.9vw,54px)]`}>First, can software read your résumé?</h2>
          <p className={`${LEAD} mt-md text-[#b5b5b5] sm:hidden`}>Upload your résumé and see its score in five areas. Premium adds what to fix first.</p>
          <p className={`${LEAD} mt-md text-[#b5b5b5] max-sm:hidden`}>
            Upload the one you have to the ATS Checker and see its score in five areas. Premium adds the full report: what to
            fix first, and the exact text a parser gets. Then tailor it to a job from there.
          </p>

          <div className="mt-lg flex items-center gap-lg sm:mt-xl lg:gap-xl">
            <p aria-label={`Example ATS score: ${score} out of 100`} className="shrink-0">
              <span aria-hidden className={`${FIGURE} block text-[64px] font-semibold leading-[0.9] tracking-[-0.05em] sm:text-[96px] md:max-lg:text-[68px]`}>{score}</span>
              <span aria-hidden className="mt-sm block text-[13px] text-[#b5b5b5]">of 100</span>
            </p>
            <ul className="@container min-w-0 flex-1">
              {areas.map((a) => (
                <li key={a.name} className="grid grid-cols-[minmax(0,1fr)_44px] items-center gap-x-sm border-t border-[var(--ink-line)] py-[9px] text-[13px] first:border-t-0 @min-[300px]:grid-cols-[minmax(0,148px)_minmax(0,1fr)_48px] @min-[300px]:gap-x-md lg:text-[14px]">
                  <span>{a.name}</span>
                  <span aria-hidden className="h-[4px] overflow-hidden rounded-full bg-[var(--ink-line)] @max-[300px]:order-last @max-[300px]:col-span-2 @max-[300px]:mt-[6px]">
                    <span className="block h-full rounded-full bg-[var(--blue-on-dark)]" style={{ width: `${(100 * a.points) / a.max}%` }} />
                  </span>
                  <span className={`${FIGURE} text-right text-[#b5b5b5]`}>
                    <span className="font-semibold text-white">{a.points}</span>/{a.max}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-lg text-[13px] leading-[1.6] text-[#b5b5b5] sm:text-[14px]">

            {PRICING.costs.atsCheck} of the Free plan&apos;s {PRICING.freeCredits} credits a check, and the file isn&apos;t stored. This is
            KripaX&apos;s own score. Employers don&apos;t see it.
          </p>
          <MoreLink href="/ats-checker" dark className="mt-md">What it checks</MoreLink>
        </Reveal>
      </div>
    </section>
  );
}
