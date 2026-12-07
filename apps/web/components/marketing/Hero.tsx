import Link from "next/link";
import { ArrowDown, ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { CTA_PRIMARY, CTA_SECONDARY, CTA_SIZE_LG, DISPLAY_FONT, LEAD } from "./cta";
import { HeroDocument } from "./HeroDocument";
import { Magnetic } from "./Magnetic";

/** The headline, word by word: each rises into place in turn (CSS, globals.css). */
const WORDS = ["Your", "experience", "deserves", "a", "better", "application."];
const ACCENT_FROM = 4;

export function Hero() {
  const delay = (s: number) => ({ animationDelay: `${s}s` });

  return (
    <section className="relative">
      <div className="mx-auto max-w-[1240px] px-gutter pb-[96px] pt-[40px] sm:pt-[64px] lg:pb-[128px] lg:pt-[72px]">
        <h1
          className={`${DISPLAY_FONT} max-w-[15ch] text-[clamp(46px,7.2vw,104px)] font-semibold leading-[0.96] tracking-[-0.048em] text-[var(--ink)] lg:max-w-none`}
        >
          {WORDS.map((word, i) => (
            <span key={word}>
              <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                <span
                  className={`kx-rise inline-block ${i >= ACCENT_FROM ? "text-[var(--blue)]" : ""}`}
                  style={delay(0.06 + i * 0.07)}
                >
                  {word}
                </span>
              </span>
              {i < WORDS.length - 1 && " "}
            </span>
          ))}
        </h1>

        <div className="mt-[40px] grid gap-[56px] lg:mt-[56px] lg:grid-cols-2 lg:gap-[40px] xl:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] xl:gap-[64px]">
          <div className="lg:pt-[8px]">
            <p style={delay(0.45)} className={`kx-fade ${LEAD} max-w-[30rem] text-[var(--slate)]`}>
              KripaX turns the résumé you already have into one written for a specific job. See where you
              match, reword your real experience in the job&apos;s language, and prepare for the interview
              that follows.
            </p>
            <div style={delay(0.55)} className="kx-fade mt-[36px] flex flex-col gap-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-md">
              <Magnetic className="w-full sm:w-auto">
                <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE_LG} group w-full sm:w-auto`}>
                  Get started free
                  <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </Magnetic>
              <a href="#transformation" className={`${CTA_SECONDARY} ${CTA_SIZE_LG} group`}>
                See how it works
                <ArrowDown size={16} className="transition-transform duration-300 group-hover:translate-y-0.5" />
              </a>
            </div>
            <p style={delay(0.65)} className="kx-fade mt-[20px] text-[13px] text-[var(--slate-2)]">
              Free to start. You review every change before it is saved.
            </p>
          </div>

          <HeroDocument />
        </div>
      </div>
    </section>
  );
}
