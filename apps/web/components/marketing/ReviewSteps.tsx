import Image from "next/image";
import { FIGURE, H2 } from "./cta";
import { MoreLink } from "./MoreLink";
import { Reveal } from "./Reveal";
import { REVIEW_STEPS } from "./review-steps";

/** The review in its four steps. The hero shows it working; How it works goes through it in full. */
export function ReviewSteps() {
  return (
    <section id="transformation" className="scroll-mt-[68px]">
      <div className="mx-auto grid max-w-[1240px] gap-[32px] px-gutter py-[72px] sm:py-[120px] lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-[72px]">
        <Reveal className="flex flex-col">
          <h2 className={`${H2} text-balance text-[var(--ink)]`}>From job description to a résumé that speaks its language.</h2>
          <MoreLink href="/how-it-works" className="mt-lg">See every step</MoreLink>
          {/* Fills the column beside the steps, so both end on the same line. */}
          <div className="relative mt-lg aspect-[3/2] overflow-hidden rounded-[18px] bg-[var(--mist)] sm:mt-xl lg:aspect-auto lg:min-h-[340px] lg:flex-1">
            <Image
              src="/photos/reading-own-pages.jpg"
              alt="A person at a desk reading through printed pages beside an open laptop"
              fill
              sizes="(min-width: 1240px) 560px, (min-width: 1024px) 45vw, 100vw"
              className="object-cover object-[30%_50%]"
            />
          </div>
        </Reveal>
        <Reveal delay={0.08} className="flex flex-col">
          <ol className="flex flex-1 flex-col border-b border-[var(--line)]">
            {REVIEW_STEPS.map((s, i) => (
              <li key={s.title} className="grid flex-1 grid-cols-[32px_minmax(0,1fr)] content-center border-t border-[var(--line)] py-[18px] sm:grid-cols-[56px_minmax(0,1fr)] sm:py-[24px]">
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
