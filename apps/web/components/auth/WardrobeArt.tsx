/**
 * The drawing beside sign-in: one résumé three times on a clothes rail, dressed
 * for three jobs. Decoration only, so it is hidden from screen readers. The
 * rail runs off the left edge of the screen; AuthScreen clips it there.
 */
const INK = "#16181d";

/** The shapes a résumé on a hanger is made of, drawn from where the hook sits on the rail. */
const HANGER = {
  hook: "M0 48V34C0 24 12 22 12 10A12 12 0 1 0-12 10",
  shoulders: "M0 48 80 82M0 48-80 82",
};
const SHIRT_NECK = "M-27 58Q0 46 27 58L0 88Z";
const SHIRT = "M-27 58-84 82Q-93 86-93 96V310Q-93 320-83 320H83Q93 320 93 310V96Q93 86 84 82L27 58 0 88Z";

/** One résumé on its hanger. Its own (0,0) is where the hook sits on the rail. */
function Outfit({ x, scale = 1, delay, colour, tint, job, tagWidth, children }: {
  x: number;
  scale?: number;
  delay: string;
  colour: string;
  tint: string;
  job: string;
  tagWidth: number;
  children: React.ReactNode;
}) {
  return (
    <g transform={`translate(${x} 20) scale(${scale})`}>
      <g className="kx-sway" style={{ animationDelay: delay }}>
        <path d={HANGER.hook} fill="none" stroke="#9aa1ad" strokeWidth="4" strokeLinecap="round" />
        <path d={HANGER.shoulders} stroke="#c99a63" strokeWidth="9" strokeLinecap="round" />
        {/* The inside of the collar, then the page cut like a shirt */}
        <path d={SHIRT_NECK} fill="#dfe3ea" />
        <path
          d={SHIRT}
          fill="#fff"
          stroke="#e3e6ec"
          filter="url(#kx-cloth)"
        />
        {/* The résumé: the same on every hanger but for its colour */}
        <rect x="-74" y="206" width="52" height="8" rx="4" fill={colour} />
        <g fill="#d9dde5">
          <rect x="-74" y="224" width="148" height="6" rx="3" />
          <rect x="-74" y="238" width="128" height="6" rx="3" />
          <rect x="-74" y="252" width="140" height="6" rx="3" />
        </g>
        <g fill={tint}>
          <rect x="-74" y="276" width="44" height="20" rx="10" />
          <rect x="-24" y="276" width="54" height="20" rx="10" />
          <rect x="36" y="276" width="38" height="20" rx="10" />
        </g>
        {children}
        {/* The label: who it is dressed for */}
        <path d="M0 312V340" stroke="#9aa1ad" strokeWidth="2" />
        <rect x={-tagWidth / 2} y="334" width={tagWidth} height="42" rx="10" fill={colour} />
        <text y="363" textAnchor="middle" fill="#fff" fontSize="23" fontWeight="600" letterSpacing="-0.3">{job}</text>
      </g>
    </g>
  );
}

/** The cloth's shadow and the rail's metal, for whichever drawing is on the page. */
function RailDefs() {
  return (
    <defs>
      <filter id="kx-cloth" x="-30%" y="-15%" width="160%" height="145%">
        <feDropShadow dx="0" dy="14" stdDeviation="13" floodColor="#1b2a5c" floodOpacity="0.14" />
      </filter>
      <linearGradient id="kx-rail" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#4a505c" />
        <stop offset="1" stopColor={INK} />
      </linearGradient>
    </defs>
  );
}

function Collar({ fill = "#fff" }: { fill?: string }) {
  return (
    <g fill={fill} stroke="#d5d9e1" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M-27 57 0 88-21 108-40 64Z" />
      <path d="M27 57 0 88 21 108 40 64Z" />
    </g>
  );
}

export function WardrobeArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 680 446" aria-hidden="true" focusable="false" className={`overflow-visible ${className}`}>
      <RailDefs />

      <rect x="-1400" y="18" width="2062" height="9" rx="4.5" fill="url(#kx-rail)" />
      <circle cx="664" cy="22.5" r="11" fill={INK} />

      {/* A designer: a pocket of pencils */}
      <Outfit x={112} delay="-1.6s" colour="#7a4df3" tint="#ebe4ff" job="Designer" tagWidth={128}>
        <Collar fill="#f4efff" />
        <g strokeLinecap="round" strokeWidth="7">
          <path d="M36 150V122" stroke="#ffb020" />
          <path d="M48 150V114" stroke="#f0548c" />
          <path d="M60 150V126" stroke="#2952ff" />
        </g>
        <path d="M26 138H70V168Q70 178 60 178H36Q26 178 26 168Z" fill="#7a4df3" />
        <path d="M31 145H65" stroke="#fff" strokeOpacity="0.6" strokeWidth="2" strokeDasharray="4 4" />
      </Outfit>

      {/* A software engineer: a hoodie with code on it */}
      <Outfit x={562} delay="-3.4s" colour="#0b7a75" tint="#d8f1ef" job="Software Engineer" tagWidth={224}>
        <path d="M-27 58-84 82Q-93 86-93 96V184Q-93 192-85 192H85Q93 192 93 184V96Q93 86 84 82L27 58 0 88Z" fill="#232b3d" />
        <path d="M-85 192Q-93 192-93 184V181H93V184Q93 192 85 192Z" fill="#171d2b" />
        <path d="M-27 56Q-50 60-46 80-32 116 0 118 32 116 46 80 50 60 27 56 20 90 0 92-20 90-27 56Z" fill="#36415a" />
        <path d="M-15 112V142M15 112V136" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M-27 148-41 160-27 172M27 148 41 160 27 172M8 145-8 175" fill="none" stroke="#4fe0c8" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </Outfit>

      {/* An analyst, in front: a shirt and tie */}
      <Outfit x={337} scale={1.1} delay="0s" colour="#2952ff" tint="#e0e7ff" job="Analyst" tagWidth={112}>
        <path d="M-5 100H5L15 172 0 190-15 172Z" fill="#2952ff" />
        <path d="M-9 122 8 110M-12 144 11 128M-14 166 14 147M-8 180 15 165" stroke="#fff" strokeOpacity="0.45" strokeWidth="3" />
        <path d="M-10 86H10L6 103H-6Z" fill="#1c3bd1" />
        <Collar />
      </Outfit>
    </svg>
  );
}

/** The same rail with one hanger: empty for a page that isn't there, or with a
 * résumé hanging crooked for an error (components/ui/LostPage). */
export function HangerArt({ art, className = "" }: { art: "empty" | "crooked"; className?: string }) {
  return (
    <svg viewBox="0 0 300 250" aria-hidden="true" focusable="false" className={`overflow-visible ${className}`}>
      <RailDefs />
      <rect x="-1800" y="18" width="3900" height="9" rx="4.5" fill="url(#kx-rail)" />
      {art === "empty" ? (
        <g transform="translate(150 20) scale(1.25)">
          <g className="kx-sway">
            <path d={HANGER.hook} fill="none" stroke="#9aa1ad" strokeWidth="4" strokeLinecap="round" />
            <path d="M0 48 84 88H-84Z" fill="none" stroke="#c99a63" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M0 88V118" stroke="#9aa1ad" strokeWidth="2" />
            <rect x="-48" y="112" width="96" height="54" rx="12" fill="#2952ff" />
            <text y="150" textAnchor="middle" fill="#fff" fontSize="32" fontWeight="700" letterSpacing="-0.5">404</text>
          </g>
        </g>
      ) : (
        <g transform="translate(150 20) rotate(13) scale(0.62) translate(0 -20)">
          <Outfit x={0} delay="0s" colour="#e5484d" tint="#ffe3e4" job="Oops" tagWidth={96}>
            <path d="M-5 100H5L15 172 0 190-15 172Z" fill="#e5484d" />
            <path d="M-10 86H10L6 103H-6Z" fill="#b3262c" />
            <Collar />
          </Outfit>
        </g>
      )}
    </svg>
  );
}
