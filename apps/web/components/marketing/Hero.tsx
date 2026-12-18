import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { CTA_PRIMARY, CTA_SECONDARY, LEAD } from "./cta";
import { HeroHeadline } from "./HeroHeadline";
import { HeroWorkbench } from "./HeroWorkbench";

/** Phone: full-width buttons, one above the other; from 640px side by side,
 *  the large ones on a laptop. */
const CTA_SIZE = "h-12 w-full px-[18px] text-[15px] sm:w-auto sm:h-[52px] sm:px-[26px]";

/** The headline, edited as it is read; then the product making the same kind of edit. */
export function Hero() {
  const delay = (s: number) => ({ animationDelay: `${s}s` });

  return (
    <section>
      <div className="mx-auto max-w-[var(--page)] px-gutter pb-[var(--section)] pt-[32px] sm:pt-[48px] lg:pt-[64px]">
        <HeroHeadline />

        <div className="mt-[20px] flex flex-col gap-xl sm:mt-[32px] sm:gap-lg lg:mt-[44px] lg:flex-row lg:items-start lg:justify-between lg:gap-[64px]">
          <p style={delay(0.45)} className={`kx-fade ${LEAD} max-w-[39rem] text-pretty text-[var(--slate)]`}>
            <span className="sm:hidden">Your résumé, rewritten in each job&apos;s own words. Interview prep included.
</span>
            <span className="max-sm:hidden">
              Turn the résumé you already have into one written for each job, in the job&apos;s own words, and prepare for the interview
              that follows.
            </span>
          </p>
          <div style={delay(0.55)} className="kx-fade shrink-0">
            <div className="flex flex-col gap-sm sm:flex-row sm:items-center">
              <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE} group`}>
                Get started free
                <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
              {/* Phones: one button; the other way in is a quiet link under it. */}
              <Link href="/how-it-works" className={`${CTA_SECONDARY} ${CTA_SIZE} max-sm:h-10 max-sm:ring-0 max-sm:text-[var(--slate)]`}>
                See how it works
              </Link>
            </div>
            <p className="mt-sm text-[13px] text-[var(--slate)] max-sm:text-center">Free to start. You review every change before it is saved.</p>
          </div>
        </div>

        <div style={delay(0.65)} className="kx-fade mt-[48px] sm:mt-[44px] lg:mt-[64px]">
          <HeroWorkbench />
        </div>
      </div>
    </section>
  );
}
