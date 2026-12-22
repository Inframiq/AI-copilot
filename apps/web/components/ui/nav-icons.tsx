/**
 * KripaX's own icons for the app's sections: the sidebar, the phone's tabs
 * and search. Small relatives of the drawings on each page (dashboard
 * scenes.tsx), drawn on a 24px grid: a 1.75px line in the text's colour, and
 * one solid part in the section's own (`--nav-accent`, the text's colour
 * where none is set). That part is `data-act`: it moves when its row is
 * hovered (globals.css).
 */
export interface NavIconProps {
  size?: number;
  /** "fill" is the page you are on: the outline's inside is tinted too. */
  weight?: "regular" | "fill";
  className?: string;
}

const ACCENT = "var(--nav-accent, currentColor)";

function NavIcon({ size = 20, weight = "regular", className, children }: NavIconProps & { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={weight === "fill" ? "currentColor" : "none"}
      fillOpacity={weight === "fill" ? 0.16 : undefined}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

/** The solid part. */
const solid = { fill: ACCENT, fillOpacity: 1, stroke: "none" } as const;

/** Dashboard: the page's own blocks, one of them lit. */
export function DashboardIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <rect x="3.5" y="3.5" width="7.25" height="9.5" rx="2" />
      <rect x="3.5" y="16.5" width="7.25" height="4" rx="1.75" />
      <rect x="14.25" y="3.5" width="6.25" height="4" rx="1.75" />
      <rect data-act="nav-up" x="13.5" y="10.25" width="7.75" height="11" rx="2.25" {...solid} />
    </NavIcon>
  );
}

/** JD Analyzer: a posting under the lens. */
export function JdIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <path d="M18.25 9V5.75a2.25 2.25 0 0 0-2.25-2.25H6.25A2.25 2.25 0 0 0 4 5.75v12.5a2.25 2.25 0 0 0 2.25 2.25H9" />
      <path d="M8 8h6.25M8 12h2" fill="none" />
      <g data-act="nav-scan">
        <circle cx="15.25" cy="15.25" r="4.5" {...solid} />
        <path d="m18.75 18.75 2.25 2.25" stroke={ACCENT} strokeWidth={2.25} />
      </g>
    </NavIcon>
  );
}

/** Resume Builder: a page with a person on it. */
export function ResumeIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <rect x="4.5" y="3" width="15" height="18" rx="2.5" />
      <path d="M14 8h2M8 13.5h8M8 17h5" fill="none" />
      <rect data-act="nav-up" x="7.25" y="5.75" width="4.5" height="4.5" rx="1.5" {...solid} />
    </NavIcon>
  );
}

/** ATS Checker: the dial, and its needle. */
export function AtsIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <path d="M4.6 18.5a9 9 0 1 1 14.8 0" />
      <path d="M8 13.25a4 4 0 0 1 1.2-2.8" fill="none" />
      <g data-act="nav-needle">
        <path d="m12 14.5 3.5-4.25" stroke={ACCENT} strokeWidth={2.25} fill="none" />
      </g>
      <circle cx="12" cy="14.75" r="2.25" {...solid} />
    </NavIcon>
  );
}

/** Improve Resume: lines of a page, the last one stepping up. */
export function ImproveIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <path d="M19 10.500V5.250A2.250 2.250 0 0 0 16.750 3h-9.500A2.250 2.250 0 0 0 5 5.250v13.500A2.250 2.250 0 0 0 7.250 21H10" />
      <path d="M8.750 7.500h6.500M8.750 11.500h3.500" fill="none" />
      <g data-act="nav-up">
        <path d="M17 21v-6.250m-3.250 2.750L17 14.250l3.250 3.250" stroke={ACCENT} strokeWidth={2.25} fill="none" />
      </g>
    </NavIcon>
  );
}

/** Cover Letter: an envelope, sealed. */
export function LetterIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <rect x="3" y="5" width="18" height="14.5" rx="2.5" />
      <path d="m3.75 7 8.25 6 8.25-6" fill="none" />
      <circle data-act="nav-up" cx="12" cy="13" r="3" {...solid} />
    </NavIcon>
  );
}

/** Interview Center: a question, and the answer coming back. */
export function InterviewIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <path d="M8.25 15H7.5l-3.25 2.5V15A2 2 0 0 1 3 13.100V5.750A2.25 2.25 0 0 1 5.25 3.500h9A2.25 2.25 0 0 1 16.5 5.750V7" />
      <path
        data-act="nav-reply"
        d="M11.75 9.500h7.500a2.25 2.25 0 0 1 2.25 2.250v4.500a2.25 2.25 0 0 1-1.5 2.120V21l-3.25-2.500h-5a2.25 2.25 0 0 1-2.25-2.250v-4.500a2.25 2.25 0 0 1 2.25-2.250Z"
        {...solid}
      />
    </NavIcon>
  );
}

/** Analytics: bars, the latest the tallest. */
export function AnalyticsIcon(props: NavIconProps) {
  return (
    <NavIcon {...props}>
      <rect x="3.5" y="13" width="4.25" height="7.5" rx="1.5" />
      <rect x="9.9" y="9" width="4.25" height="11.5" rx="1.5" />
      <rect data-act="nav-up" x="15.75" y="3" width="5.5" height="18.25" rx="1.9" {...solid} />
    </NavIcon>
  );
}
