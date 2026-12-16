/**
 * The four drawings on the Dashboard's quick actions. Each is a small piece
 * of the product itself (a posting with one skill picked out, a page being
 * added, a score dial, a question and its answer) on one grid: 48px square,
 * a 1.75px cobalt line, a white sheet and one cobalt wash.
 */
const INK = "var(--color-primary)";
const SHEET = "var(--color-surface-container-lowest)";
const WASH = "var(--color-primary-fixed-dim)";

/** `left` is where the drawing starts, so its edge lines up with the text. */
function Glyph({ left, children }: { left: number; children: React.ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox={`${left} 0 48 48`}
      fill="none"
      stroke={INK}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-10 w-10 shrink-0 sm:h-12 sm:w-12"
    >
      {children}
    </svg>
  );
}

/** A page with its corner folded, for the two that are about one. */
function Sheet() {
  return (
    <>
      <path d="M26 4H11a4 4 0 0 0-4 4v32a4 4 0 0 0 4 4h24a4 4 0 0 0 4-4V17L26 4Z" fill={SHEET} />
      <path d="M26 4v9a4 4 0 0 0 4 4h9L26 4Z" fill={WASH} />
    </>
  );
}

export function AnalyzeGlyph() {
  return (
    <Glyph left={6}>
      <Sheet />
      <path d="M14 15h6" />
      <rect x="12" y="21.5" width="22" height="7" rx="2" fill={WASH} stroke="none" />
      <path d="M15 25h11M14 35h6" />
      <circle cx="34" cy="36" r="6.5" fill={SHEET} />
      <path d="m38.8 40.8 4.2 4.2" />
    </Glyph>
  );
}

export function CreateGlyph() {
  return (
    <Glyph left={6}>
      <Sheet />
      <rect x="13" y="12" width="7" height="7" rx="2" fill={WASH} stroke="none" />
      <path d="M14 26h17M14 32h9" />
      <circle cx="37" cy="37" r="8" fill={INK} />
      <path d="M37 33.5v7M33.5 37h7" stroke={SHEET} />
    </Glyph>
  );
}

export function ScoreGlyph() {
  return (
    <Glyph left={3}>
      <circle cx="24" cy="24" r="20" fill={SHEET} />
      {/* The dial: three quarters of a circle, filled to the needle. */}
      <path d="M14.8 33.2a13 13 0 1 1 18.4 0" stroke={WASH} strokeWidth={4.5} />
      <path d="M14.8 33.2a13 13 0 0 1 14.8-20.9" strokeWidth={4.5} />
      <path d="m24 25 4.5-6.5" />
      <circle cx="24" cy="25" r="2.5" fill={INK} />
      <path d="M20.5 35.5h7" />
    </Glyph>
  );
}

export function PracticeGlyph() {
  return (
    <Glyph left={4}>
      <path d="M9 5h20a4 4 0 0 1 4 4v11a4 4 0 0 1-4 4H16l-6 5v-5H9a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" fill={SHEET} />
      <path d="M12 12h14M12 17h5" />
      <path d="M23 20h16a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4v5l-6-5H23a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4Z" fill={WASH} />
      <path d="M25.5 29h.01M31 29h.01M36.5 29h.01" strokeWidth={3} />
    </Glyph>
  );
}
