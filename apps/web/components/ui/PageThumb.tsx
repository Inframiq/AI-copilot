const LINES = {
  // A name, then two blocks of points.
  resume: "M7.5 17.5h21M7.5 21.5h21M7.5 25.5h14M7.5 31.5h21M7.5 35.5h17",
  // A greeting, one paragraph after another, a signature.
  letter: "M7.5 18.5h21M7.5 22.5h21M7.5 26.5h21M7.5 30.5h15M7.5 37h8",
};

/**
 * A saved page at thumbnail size, for lists of résumés and letters: the row
 * opens what it pictures. `accent` marks the one that stands apart (the
 * master résumé). Put `group` on the row and it wakes on hover.
 */
export function PageThumb({
  kind = "resume",
  accent = false,
  plain = false,
  className = "",
}: {
  kind?: keyof typeof LINES;
  accent?: boolean;
  /** No name line: a page further down a pile. */
  plain?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 36 46"
      fill="none"
      strokeLinecap="round"
      className={`h-[46px] w-9 shrink-0 ${className}`}
    >
      <path
        d="M4.5.75h20L35.25 11.5v30a3.75 3.75 0 0 1-3.75 3.75h-27A3.75 3.75 0 0 1 .75 41.5v-37A3.75 3.75 0 0 1 4.5.75Z"
        strokeWidth={1.25}
        strokeLinejoin="round"
        className="fill-surface-container-lowest stroke-outline-variant transition-[stroke] duration-150 group-hover:stroke-primary"
      />
      <path
        d="M24.5.75v7.5a3.25 3.25 0 0 0 3.25 3.25h7.5L24.5.75Z"
        strokeWidth={1.25}
        strokeLinejoin="round"
        className={`transition-[stroke,fill] duration-150 group-hover:fill-primary-fixed group-hover:stroke-primary ${
          accent ? "fill-primary-fixed-dim stroke-primary" : "fill-surface-container stroke-outline-variant"
        }`}
      />
      <path
        d="M7.5 10.5h10"
        strokeWidth={2.75}
        className={`transition-[stroke] duration-150 group-hover:stroke-primary ${accent ? "stroke-primary" : plain ? "stroke-surface-container-highest" : "stroke-on-primary-fixed"}`}
      />
      <path d={LINES[kind]} strokeWidth={1.75} className="stroke-surface-container-highest" />
    </svg>
  );
}
