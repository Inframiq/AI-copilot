import Link from "next/link";
import { ArrowDown, ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { CTA_PRIMARY, CTA_SIZE_LG, DISPLAY_FONT } from "./cta";
import { Magnetic } from "./Magnetic";
import { ProductStage } from "./ProductStage";

/** The headline, word by word: each rises into place in turn (CSS, globals.css). */
// "every job." stays together, so the accent never breaks across lines.
const WORDS = ["One", "résumé", "won't", "fit", "every job."];
const ACCENT_FROM = 4;

/**
 * Product first: the claim and the two actions on the left, the tailoring
 * view itself on the right, running past the page's edge. Near-black, sitting
 * under the transparent nav (the -68px pulls it up behind the bar). All of it
 * is CSS-animated, so the text and buttons are usable from the first paint.
 */
export function Hero() {
  const delay = (s: number) => ({ animationDelay: `${s}s` });

  return (
    <section className="relative -mt-[68px] overflow-hidden bg-[var(--ink)] pt-[68px] text-white">
      {/* A faint horizon of light along the bottom edge. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />

      <div className="mx-auto grid max-w-[1240px] items-center gap-[56px] px-gutter pb-[88px] pt-[48px] lg:min-h-[min(780px,calc(100svh-68px))] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-[48px] xl:grid-cols-[minmax(0,4.6fr)_minmax(0,7.4fr)] xl:gap-[56px] lg:py-[72px]">
        <div className="relative z-10">
          <h1
            className={`${DISPLAY_FONT} text-[clamp(46px,5.1vw,76px)] font-semibold leading-[0.98] tracking-[-0.05em]`}
          >
            {WORDS.map((word, i) => (
              <span key={word}>
                <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                  <span
                    className={`kx-rise inline-block ${i >= ACCENT_FROM ? "text-[var(--blue-on-dark)]" : ""}`}
                    style={delay(0.05 + i * 0.06)}
                  >
                    {word}
                  </span>
                </span>
                {i < WORDS.length - 1 && " "}
              </span>
            ))}
          </h1>

          <p style={delay(0.4)} className="kx-fade mt-lg max-w-[27rem] text-[17px] leading-[1.6] text-[#b9bec8] sm:text-[19px]">
            Tailor your résumé to each job, build stronger applications and prepare for the interview that follows.
          </p>

          <div style={delay(0.5)} className="kx-fade mt-xl flex flex-col gap-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-md">
            <Magnetic className="w-full sm:w-auto">
              <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE_LG} group w-full sm:w-auto`}>
                Get started free
                <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
            </Magnetic>
            <a
              href="#transformation"
              className={`group inline-flex ${CTA_SIZE_LG} items-center justify-center gap-xs whitespace-nowrap rounded-full text-[15px] font-semibold text-white ring-1 ring-inset ring-white/20 transition-[box-shadow] duration-300 hover:ring-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-on-dark)]`}
            >
              Explore KripaX
              <ArrowDown size={16} className="transition-transform duration-300 group-hover:translate-y-0.5" />
            </a>
          </div>
          <p style={delay(0.6)} className="kx-fade mt-[20px] text-[13px] text-[var(--slate-2)]">
            Free to start. You review every change before it is saved.
          </p>
        </div>

        {/* The window's frame runs past the page's right edge (clipped by the
            section); its contents stop inside it (--kx-bleed, ProductStage). */}
        <div
          className="relative lg:w-[calc(100%+var(--kx-bleed))]"
          style={{ ["--kx-bleed" as string]: "calc(max(0px, (100vw - 1240px) / 2) + 64px)" }}
        >
          <ProductStage />
        </div>
      </div>
    </section>
  );
}
