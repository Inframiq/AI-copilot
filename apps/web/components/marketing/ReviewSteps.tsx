import { FIGURE, H2 } from "./cta";
import { MoreLink } from "./MoreLink";
import { Reveal } from "./Reveal";
import { REVIEW_STEPS } from "./review-steps";

/** The review in its four steps. The hero shows it working; How it works goes through it in full. */
export function ReviewSteps() {
  return (
    <section id="transformation" className="scroll-mt-[68px]">
      <div className="mx-auto grid max-w-[1240px] gap-[32px] px-gutter py-[72px] sm:py-[120px] lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-[72px]">
        <Reveal className="lg:sticky lg:top-[116px] lg:self-start">
          <h2 className={`${H2} text-balance text-[var(--ink)]`}>From job description to a résumé that speaks its language.</h2>
          <MoreLink href="/how-it-works" className="mt-lg">See every step</MoreLink>
        </Reveal>
        <Reveal delay={0.08}>
          <ol className="border-b border-[var(--line)]">
            {REVIEW_STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[32px_minmax(0,1fr)] border-t border-[var(--line)] py-[18px] sm:grid-cols-[56px_minmax(0,1fr)] sm:py-[24px]">
                <span className={`${FIGURE} text-[18px] font-semibold leading-[1.3] text-[var(--blue)] sm:text-[22px]`}>{i + 1}</span>
                <span>
                  <span className="block text-[18px] font-semibold leading-[1.3] tracking-[-0.015em] text-[var(--ink)] sm:text-[22px]">{s.title}</span>
                  <span className="mt-[6px] block text-[15px] leading-[1.55] text-[var(--slate)] sm:text-[16px]">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}
