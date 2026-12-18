import { DISPLAY_FONT } from "./cta";

/**
 * The headline makes the edit KripaX makes: it arrives as "a generic
 * application", "generic" is struck out and "better" is written in. Blue is
 * the edit and nothing else. All CSS (globals.css, .kx-edit), so it plays
 * without waiting for JavaScript; reduced motion shows the finished line.
 *
 * The struck word is drawn from an attribute and hidden from screen readers:
 * the headline people hear, copy and search engines read is the finished one.
 *
 * The small negative margins set the round and stemmed letters on the same
 * left edge as the Y.
 *
 * Laptop, two lines: Your experience deserves a / generic better
 * application. Phone, four: Your experience / deserves a / generic better /
 * application.
 */
export function HeroHeadline() {
  return (
    <h1
      className={`kx-edit ${DISPLAY_FONT} whitespace-nowrap text-[10.8vw] font-semibold leading-[0.94] tracking-[-0.055em] text-[var(--ink)] sm:text-[min(7.6vw,97px)] sm:leading-[0.96] 3xl:text-[112px]`}
    >
      <span className="kx-edit-in">Your experience</span> <br className="sm:hidden" />
      <span className="kx-edit-in max-sm:-ml-[0.032em]" style={{ animationDelay: "0.08s" }}>deserves a</span> <br />
      <span aria-hidden className="kx-edit-old -ml-[0.032em]" data-word="generic" />
      <span className="ml-[0.2em]"><span className="kx-edit-new">better</span></span> <br className="sm:hidden" />
      <span className="kx-edit-shift"><span className="kx-edit-in" style={{ animationDelay: "0.16s" }}>application.</span></span>
    </h1>
  );
}
