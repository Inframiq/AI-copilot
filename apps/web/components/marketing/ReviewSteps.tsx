import Image from "next/image";
import { FIGURE, H2 } from "./cta";
import { MoreLink } from "./MoreLink";
import { Reveal } from "./Reveal";
import { REVIEW_STEPS } from "./review-steps";

/** The review in its four steps. The hero shows it working; How it works goes through it in full. */
export function ReviewSteps() {
  return (
    <section id="transformation" className="scroll-mt-[68px]">
      <div className="mx-auto grid max-w-[var(--page)] gap-[32px] px-gutter py-[var(--section-sm)] md:grid-cols-2 md:gap-[calc(var(--columns)*0.9)]">
        <Reveal className="flex flex-col">
          <h2 className={`${H2} text-balance text-[var(--ink)]`}>From job description to a résumé that speaks its language.</h2>
          <MoreLink href="/how-it-works" className="mt-lg max-sm:hidden">See every step</MoreLink>
          {/* Fills the column beside the steps, so both end on the same line. */}
          <div className="relative mt-lg aspect-[3/2] overflow-hidden rounded-[18px] bg-[var(--mist)] sm:mt-xl md:aspect-auto md:min-h-[280px] md:flex-1 lg:min-h-[340px]">
            <Image
              src="/photos/reading-own-pages.jpg"
              alt="A person at a desk reading through printed pages beside an open laptop"
              fill
              sizes="(min-width: 1680px) 650px, (min-width: 1240px) 560px, (min-width: 768px) 46vw, 100vw"
              className="object-cover object-[30%_50%]"
            />
          </div>
        </Reveal>
        <Reveal delay={0.08} className="flex flex-col">
          {/* Phones: a timeline, each step a numbered stop on one line. */}
          <ol className="flex flex-1 flex-col sm:border-b sm:border-[var(--line)]">
            {REVIEW_STEPS.map((s, i) => (
              <li
                key={s.title}
                className="relative grid flex-1 grid-cols-[48px_minmax(0,1fr)] content-center py-[14px] max-sm:items-center before:absolute before:bottom-[-14px] before:left-[17px] before:top-[50px] before:w-[2px] before:bg-[var(--blue-soft)] last:before:hidden sm:grid-cols-[40px_minmax(0,1fr)] sm:border-t sm:border-[var(--line)] sm:py-[20px] sm:before:hidden lg:grid-cols-[56px_minmax(0,1fr)] lg:py-[24px]"
              >
                <span
                  className={`${FIGURE} text-[18px] font-semibold leading-[1.3] text-[var(--blue)] max-sm:grid max-sm:h-[36px] max-sm:w-[36px] max-sm:place-items-center max-sm:rounded-full max-sm:bg-[var(--blue-soft)] max-sm:text-[16px] lg:text-[22px]`}
                >
                  {i + 1}
                </span>

                <span>
                  <span className="block text-[18px] font-semibold leading-[1.3] tracking-[-0.015em] text-[var(--ink)] lg:text-[22px]">{s.title}</span>
                  {/* Phones: the four steps by name; How it works has each in full. */}
                  <span className="mt-[6px] block text-[15px] leading-[1.55] text-[var(--slate)] max-sm:hidden sm:text-[16px]">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <MoreLink href="/how-it-works" className="mt-lg sm:hidden">See every step</MoreLink>

        </Reveal>
      </div>
    </section>
  );
}
