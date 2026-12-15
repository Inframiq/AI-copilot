import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { CTA_PRIMARY, CTA_SECONDARY, LEAD } from "./cta";
import { HeroHeadline } from "./HeroHeadline";
import { HeroWorkbench } from "./HeroWorkbench";

/** Phone: two buttons side by side, so a shorter pill; laptop: the large one. */
const CTA_SIZE = "h-12 px-[18px] text-[14px] max-[359px]:px-[12px] max-[359px]:text-[13px] sm:h-[52px] sm:px-[26px] sm:text-[15px]";

/** The headline, edited as it is read; then the product making the same kind of edit. */
export function Hero() {
  const delay = (s: number) => ({ animationDelay: `${s}s` });

  return (
    <section>
      <div className="mx-auto max-w-[var(--page)] px-gutter pb-[var(--section)] pt-[32px] sm:pt-[48px] lg:pt-[64px]">
        <HeroHeadline />

        <div className="mt-[20px] flex flex-col gap-lg sm:mt-[32px] lg:mt-[44px] lg:flex-row lg:items-start lg:justify-between lg:gap-[64px]">
          <p style={delay(0.45)} className={`kx-fade ${LEAD} max-w-[39rem] text-pretty text-[var(--slate)]`}>
            Turn the résumé you already have into one written for each job, in the job&apos;s own words, and prepare for the interview
            that follows.
          </p>
          <div style={delay(0.55)} className="kx-fade shrink-0">
            <div className="flex items-center gap-sm">
              <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE} group`}>
                Get started free
                <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
              <Link href="/how-it-works" className={`${CTA_SECONDARY} ${CTA_SIZE}`}>
                See how it works
              </Link>
            </div>
            <p className="mt-sm text-[13px] text-[var(--slate)]">Free to start. You review every change before it is saved.</p>
          </div>
        </div>

        <div style={delay(0.65)} className="kx-fade mt-[36px] sm:mt-[44px] lg:mt-[64px]">
          <HeroWorkbench />
        </div>
      </div>
    </section>
  );
}
