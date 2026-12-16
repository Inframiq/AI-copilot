/**
 * KripaX's own drawings, for the places an interface icon is too small to
 * carry: the Dashboard's quick actions and each section's empty state. (The
 * sidebar, buttons and menus keep Phosphor.)
 *
 * One recipe, so they read as a set. A 32px square drawn at its own size; a
 * 1.75px deep-navy outline over white paper; and a single cobalt part, the
 * one that does the work (the lens, the plus, the needle, the answer). That
 * part is marked `data-act`: it moves a little when its card is hovered
 * (globals.css).
 */
const NAVY = "var(--color-on-primary-fixed)";
const COBALT = "var(--color-primary)";
const PAPER = "var(--color-surface-container-lowest)";
const WASH = "var(--color-primary-fixed-dim)";

function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 32 32"
      fill="none"
      stroke={NAVY}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-8 w-8 shrink-0"
    >
      {children}
    </svg>
  );
}

/** A page with its corner folded, for the ones that are about a page. */
function Sheet() {
  return (
    <>
      <path
        d="M16.5 3.5H8A2.5 2.5 0 0 0 5.5 6v20A2.5 2.5 0 0 0 8 28.5h14a2.5 2.5 0 0 0 2.5-2.5V11.5l-8-8Z"
        fill={PAPER}
      />
      <path d="M16.5 3.5V9A2.5 2.5 0 0 0 19 11.5h5.5" />
    </>
  );
}

/** JD Analyzer: a posting under the lens. */
export function AnalyzeGlyph() {
  return (
    <Glyph>
      <Sheet />
      <path d="M10 12h2.5M10 17h4M10 22h3" />
      <g data-act="scan">
        <circle cx="20.5" cy="20.5" r="7.25" fill={PAPER} stroke="none" />
        <circle cx="20.5" cy="20.5" r="5" fill={WASH} stroke={COBALT} strokeWidth={2} />
        <path d="m24.25 24.25 4 4" stroke={COBALT} strokeWidth={2.25} />
      </g>
    </Glyph>
  );
}

/** Resume Builder: a page, and one more. */
export function CreateGlyph() {
  return (
    <Glyph>
      <Sheet />
      <path d="M10 12h2.5M10 17h9M10 22h4" />
      <circle cx="23" cy="23" r="7.5" fill={PAPER} stroke="none" />
      <circle cx="23" cy="23" r="5.75" fill={COBALT} stroke="none" />
      <path data-act="turn" d="M23 20.25v5.5M20.25 23h5.5" stroke={PAPER} strokeWidth={1.75} />
    </Glyph>
  );
}

/** ATS Checker: a dial, the needle on its way up. */
export function ScoreGlyph() {
  return (
    <Glyph>
      <path
        d="M3.5 19a12.5 12.5 0 0 1 25 0c0 1.9-.4 3.7-1.2 5.3-.4.8-1.2 1.2-2.1 1.2H6.8c-.9 0-1.7-.4-2.1-1.2A12 12 0 0 1 3.5 19Z"
        fill={PAPER}
      />
      <path d="M7.75 19a8.25 8.25 0 0 1 2.42-5.83" />
      <path d="M16 10.75A8.25 8.25 0 0 1 24.25 19" stroke={WASH} strokeWidth={2.5} />
      <g data-act="rise">
        <path d="m16 20 4.25-5.25" stroke={COBALT} strokeWidth={2.25} />
      </g>
      <circle cx="16" cy="20" r="2.4" fill={COBALT} stroke="none" />
    </Glyph>
  );
}

/** Interview Center: a question, and the answer coming back. */
export function PracticeGlyph() {
  return (
    <Glyph>
      <path
        d="M6 4.5h13A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-7.5L7.5 21v-3.5H6A2.5 2.5 0 0 1 3.5 15V7A2.5 2.5 0 0 1 6 4.5Z"
        fill={PAPER}
      />
      <path d="M8 9.25h8" />
      <g data-act="reply">
        <path
          d="M14.5 12.5H26A2.75 2.75 0 0 1 28.75 15.25v7A2.75 2.75 0 0 1 26 25h-.75v3.25L21.5 25h-7a2.75 2.75 0 0 1-2.75-2.75v-7a2.75 2.75 0 0 1 2.75-2.75Z"
          fill={COBALT}
          stroke={PAPER}
          strokeWidth={2}
          paintOrder="stroke"
        />
        <path d="M16.25 18.75h.01M20.25 18.75h.01M24.25 18.75h.01" stroke={PAPER} strokeWidth={2.25} />
      </g>
    </Glyph>
  );
}

/** Cover Letter: a letter out of its envelope. */
export function LetterGlyph() {
  return (
    <Glyph>
      <path d="M3.5 14 16 22l12.5-8v11.5a2.5 2.5 0 0 1-2.5 2.5H6a2.5 2.5 0 0 1-2.5-2.5V14Z" fill={PAPER} />
      <path d="M8 16.5V6.5A2.5 2.5 0 0 1 10.5 4h11A2.5 2.5 0 0 1 24 6.5v10L16 22l-8-5.5Z" fill={PAPER} />
      <path d="M12 9h4M12 13.25h8" stroke={COBALT} strokeWidth={2} />
      <path d="m3.5 14 4.5-3.5M28.5 14 24 10.5" />
    </Glyph>
  );
}

/** Analytics: bars, the latest the tallest. */
export function TrendGlyph() {
  return (
    <Glyph>
      <rect x="4" y="17" width="6" height="11" rx="1.75" fill={PAPER} />
      <rect x="13" y="11.5" width="6" height="16.5" rx="1.75" fill={PAPER} />
      <rect x="21.5" y="4.5" width="7.5" height="24" rx="2" fill={COBALT} stroke="none" />
    </Glyph>
  );
}

/** The frame a glyph sits in: white, hairline, a breath of shadow. */
export function GlyphTile({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className={`grid h-13 w-13 shrink-0 place-items-center rounded-xl border border-tint-line bg-surface-container-lowest shadow-sm ${className}`}
    >
      {children}
    </span>
  );
}
