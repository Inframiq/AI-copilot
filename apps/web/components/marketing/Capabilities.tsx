import Image from "next/image";
import { H2 } from "./cta";
import { MoreLink } from "./MoreLink";
import { PrepareStages } from "./PrepareStages";
import { Reveal } from "./Reveal";
import { TemplatePicker } from "./TemplatePicker";

/**
 * What KripaX does around the review: build (the real templates, and the
 * letter), then prepare and track. The Humanize level is in the hero's
 * product view and, in full, on Features. Every demo uses example content
 * and says so.
 */
export function Capabilities() {
  return (
    <section id="features" className="scroll-mt-[68px]">
      <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section-sm)]">
        <Reveal className="flex flex-wrap items-end justify-between gap-md">
          <h2 className={`${H2} max-w-[18ch] text-balance text-[var(--ink)]`}>Everything between the job post and the interview.</h2>
          <MoreLink href="/features">See every feature</MoreLink>
        </Reveal>
        <Reveal className="mt-[28px] border-t border-[var(--line)] pt-[32px] md:mt-[40px] md:pt-[44px] lg:mt-[56px] lg:pt-[64px]">
          <TemplatePicker />
        </Reveal>
      </div>

      <div className="border-y border-[var(--line)] bg-[var(--mist)]">
        <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section-sm)]">
          <Reveal>
            <h3 className={`${H2} text-[var(--ink)]`}>From application to interview.</h3>
            {/* Phones: the example below is the picture. */}
            <div className="relative mt-[28px] aspect-[3/2] overflow-hidden rounded-[18px] bg-[#e6e6e6] max-sm:hidden sm:aspect-[21/9] lg:mt-[48px]">

              <Image
                src="/photos/interview-by-window.jpg"
                alt="Two people talking across a small round table in a sunlit office"
                fill
                sizes="(min-width: 1680px) 1392px, (min-width: 1240px) 1192px, 100vw"
                className="object-cover object-[50%_42%]"
              />
            </div>
            <div className="mt-[28px] md:mt-[40px] lg:mt-[56px]">
              <PrepareStages />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
