/**
 * The small drawing on each policy page: one everyday object for what the page
 * is about, each with the same plain face. Decoration only, so all of them are
 * hidden from screen readers. The same flat style as the clothes rail beside
 * sign-in (components/auth/WardrobeArt.tsx).
 */
const INK = "#16181d";
const LINE = "#d9dde5";
const EDGE = "#e3e6ec";

export type LegalArtName = "terms" | "privacy" | "cookies" | "refunds" | "shipping" | "deletion" | "contact";

/** Two eyes and a smile, centred on (x, y). */
function Face({ x, y, scale = 1, colour = INK }: { x: number; y: number; scale?: number; colour?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="kx-blink" fill={colour}>
        <ellipse cx="-13" rx="3.6" ry="4.8" />
        <ellipse cx="13" rx="3.6" ry="4.8" />
      </g>
      <path d="M-7 9Q0 17 7 9" fill="none" stroke={colour} strokeWidth="3.4" strokeLinecap="round" />
    </g>
  );
}

/** A written page, its top right corner folded. */
function Sheet({ x, y, w, h, rotate = 0, children }: { x: number; y: number; w: number; h: number; rotate?: number; children?: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate} ${w / 2} ${h / 2})`}>
      <path
        d={`M10 0H${w - 28}L${w} 28V${h - 10}Q${w} ${h} ${w - 10} ${h}H10Q0 ${h} 0 ${h - 10}V10Q0 0 10 0Z`}
        fill="#fff"
        stroke={EDGE}
        filter="url(#kx-legal-shadow)"
      />
      <path d={`M${w - 28} 0V20Q${w - 28} 28 ${w - 20} 28H${w}Z`} fill="#e9ecf2" />
      {children}
    </g>
  );
}

const ART: Record<LegalArtName, React.ReactNode> = {
  // An agreement being signed, with its rosette
  terms: (
    <>
      <Sheet x={74} y={18} w={176} h={236} rotate={-4}>
        <rect x="22" y="28" width="74" height="10" rx="5" fill="#2952ff" />
        <g fill={LINE}>
          <rect x="22" y="56" width="130" height="7" rx="3.5" />
          <rect x="22" y="74" width="112" height="7" rx="3.5" />
          <rect x="22" y="92" width="126" height="7" rx="3.5" />
          <rect x="22" y="110" width="88" height="7" rx="3.5" />
        </g>
        <path d="M22 200H108" stroke="#b6bcc8" strokeWidth="2" strokeDasharray="5 5" />
        <path d="M26 188C36 158 46 158 42 182 40 196 56 168 62 172 66 176 58 190 68 186 78 180 82 178 94 182" fill="none" stroke="#2952ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </Sheet>
      <path d="M214 196 200 258 225 244 250 258 236 196Z" fill="#1c3bd1" />
      <g fill="#2952ff">
        <rect x="188" y="134" width="74" height="74" rx="14" />
        <rect x="188" y="134" width="74" height="74" rx="14" transform="rotate(30 225 171)" />
        <rect x="188" y="134" width="74" height="74" rx="14" transform="rotate(60 225 171)" />
      </g>
      <circle cx="225" cy="171" r="32" fill="#fff" />
      <Face x={225} y={167} scale={0.95} colour="#1c3bd1" />
    </>
  ),
  // A résumé kept in a folder, behind a padlock
  privacy: (
    <>
      <path d="M62 74Q62 62 74 62H132L148 80H270Q282 80 282 92V210H62Z" fill="#0b7a5c" />
      <Sheet x={92} y={28} w={150} h={170} rotate={-3}>
        <circle cx="34" cy="36" r="14" fill="#d9f3ea" />
        <rect x="58" y="26" width="56" height="8" rx="4" fill="#0b8a68" />
        <rect x="58" y="42" width="40" height="6" rx="3" fill={LINE} />
        <rect x="20" y="66" width="108" height="6" rx="3" fill={LINE} />
        <rect x="20" y="80" width="92" height="6" rx="3" fill={LINE} />
      </Sheet>
      <path d="M50 122Q48 110 60 110H284Q296 110 294 122L284 232Q283 244 271 244H73Q61 244 60 232Z" fill="#12a67c" />
      <path d="M148 158V138A24 24 0 0 1 196 138V158" fill="none" stroke={INK} strokeWidth="11" strokeLinecap="round" />
      <rect x="126" y="154" width="92" height="76" rx="18" fill="#ffc53d" filter="url(#kx-legal-shadow)" />
      <Face x={172} y={186} scale={1.15} />
    </>
  ),
  // A bitten cookie with a glass of milk
  cookies: (
    <>
      <path d="M232 92H312L302 236Q301 246 291 246H253Q243 246 242 236Z" fill="#e9eeff" />
      <path d="M235 132Q254 122 272 132T309 132L302 236Q301 246 291 246H253Q243 246 242 236Z" fill="#fff" />
      <path d="M232 92H312L302 236Q301 246 291 246H253Q243 246 242 236Z" fill="none" stroke="#c9d3f5" strokeWidth="4" strokeLinejoin="round" />
      <path d="M284 112 300 44" stroke="#2952ff" strokeWidth="9" strokeLinecap="round" />
      <g filter="url(#kx-legal-shadow)">
        <path
          d="M170 52A26 26 0 0 0 202 84 26 26 0 0 0 232 116 96 96 0 1 1 138 46 110 110 0 0 1 170 52Z"
          fill="#e0a868"
          stroke="#c98b48"
          strokeWidth="6"
          strokeLinejoin="round"
        />
      </g>
      <g fill="#6f4324">
        <rect x="96" y="72" width="22" height="18" rx="8" transform="rotate(-18 107 81)" />
        <rect x="60" y="116" width="20" height="17" rx="8" transform="rotate(14 70 124)" />
        <rect x="146" y="82" width="18" height="16" rx="8" />
        <rect x="82" y="196" width="22" height="18" rx="8" transform="rotate(24 93 205)" />
        <rect x="148" y="204" width="22" height="18" rx="8" transform="rotate(-12 159 213)" />
        <rect x="192" y="152" width="20" height="17" rx="8" transform="rotate(16 202 160)" />
      </g>
      <Face x={132} y={146} scale={1.5} colour="#3f2410" />
      <g fill="#c98b48">
        <circle cx="218" cy="62" r="5" />
        <circle cx="236" cy="80" r="3.5" />
        <circle cx="210" cy="40" r="3" />
      </g>
    </>
  ),
  // A receipt, with the money on its way back
  refunds: (
    <>
      <path
        d="M78 30Q78 20 88 20H214Q224 20 224 30V236L206 222 188 236 169 222 151 236 133 222 114 236 96 222 78 236Z"
        fill="#fff"
        stroke={EDGE}
        strokeLinejoin="round"
        filter="url(#kx-legal-shadow)"
      />
      <rect x="100" y="46" width="64" height="10" rx="5" fill="#7a4df3" />
      <g fill={LINE}>
        <rect x="100" y="76" width="60" height="7" rx="3.5" />
        <rect x="180" y="76" width="24" height="7" rx="3.5" />
        <rect x="100" y="96" width="48" height="7" rx="3.5" />
        <rect x="180" y="96" width="24" height="7" rx="3.5" />
      </g>
      <path d="M100 120H204" stroke="#b6bcc8" strokeWidth="2" strokeDasharray="5 5" />
      <rect x="100" y="136" width="36" height="9" rx="4.5" fill="#7a4df3" />
      <path d="M300 112A66 66 0 0 0 206 70" fill="none" stroke="#7a4df3" strokeWidth="9" strokeLinecap="round" />
      <path d="M226 48 203 71 230 88" fill="none" stroke="#7a4df3" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="236" cy="184" r="58" fill="#f0a91b" />
      <circle cx="236" cy="180" r="58" fill="#ffc53d" />
      <circle cx="236" cy="180" r="45" fill="none" stroke="#e79f14" strokeWidth="4" />
      <Face x={236} y={176} scale={1.4} colour="#5a3a00" />
    </>
  ),
  // Nothing in a box: it arrives in the browser
  shipping: (
    <>
      <g filter="url(#kx-legal-shadow)">
        <rect x="48" y="84" width="222" height="160" rx="16" fill="#fff" stroke={EDGE} />
      </g>
      <path d="M48 100Q48 84 64 84H254Q270 84 270 100V116H48Z" fill="#2952ff" />
      <g fill="#fff">
        <circle cx="68" cy="100" r="5" />
        <circle cx="86" cy="100" r="5" opacity="0.7" />
        <circle cx="104" cy="100" r="5" opacity="0.45" />
      </g>
      <Face x={159} y={166} scale={1.6} />
      <rect x="104" y="210" width="110" height="12" rx="6" fill="#e0e7ff" />
      <rect x="104" y="210" width="78" height="12" rx="6" fill="#2952ff" />
      <path d="M212 84C196 46 224 26 238 44 250 62 218 74 222 50 226 32 248 30 266 36" fill="none" stroke="#9db0ff" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 10" />
      <path d="M264 44 336 10 312 84 294 58Z" fill="#fff" stroke="#2952ff" strokeWidth="4" strokeLinejoin="round" />
      <path d="M336 10 294 58 290 80 303 70Z" fill="#c9d5ff" stroke="#2952ff" strokeWidth="4" strokeLinejoin="round" />
    </>
  ),
  // A shredder taking a page
  deletion: (
    <>
      <Sheet x={116} y={6} w={128} h={130}>
        <rect x="20" y="24" width="50" height="9" rx="4.5" fill="#e5484d" />
        <rect x="20" y="46" width="88" height="6" rx="3" fill={LINE} />
        <rect x="20" y="60" width="74" height="6" rx="3" fill={LINE} />
        <rect x="20" y="74" width="84" height="6" rx="3" fill={LINE} />
      </Sheet>
      <g fill="#fff" stroke={EDGE} strokeWidth="1.5">
        <path d="M120 176H134L130 254H118Z" />
        <path d="M140 176H154L156 262H143Z" />
        <path d="M160 176H174L170 250H158Z" />
        <path d="M181 176H195L199 264H186Z" />
        <path d="M201 176H215L213 252H200Z" />
        <path d="M222 176H236L243 258H230Z" />
      </g>
      <g fill="#e5484d">
        <path d="M120 196H133L132.500 204H119.500Z" />
        <path d="M140.500 190H154.300L154.500 198H140.700Z" />
      </g>
      <g filter="url(#kx-legal-shadow)">
        <rect x="76" y="100" width="208" height="88" rx="22" fill="#e5484d" />
      </g>
      <rect x="102" y="108" width="156" height="9" rx="4.5" fill="#8f1d22" />
      <Face x={180} y={146} scale={1.45} colour="#fff" />
      <circle cx="260" cy="168" r="5" fill="#ffd0d1" />
    </>
  ),
  // A letter coming out of its envelope
  contact: (
    <>
      <path d="M60 116 180 34 300 116V120H60Z" fill="#d9541e" />
      <Sheet x={96} y={20} w={168} h={150}>
        <rect x="24" y="28" width="60" height="9" rx="4.5" fill="#f2703a" />
        <rect x="24" y="50" width="116" height="7" rx="3.5" fill={LINE} />
        <rect x="24" y="66" width="98" height="7" rx="3.5" fill={LINE} />
      </Sheet>
      <path d="M60 116 160 178Q180 190 200 178L300 116V232Q300 246 286 246H74Q60 246 60 232Z" fill="#ff8a52" filter="url(#kx-legal-shadow)" />
      <path d="M64 242 146 170M296 242 214 170" stroke="#f2703a" strokeWidth="4" strokeLinecap="round" />
      <Face x={180} y={208} scale={1.3} colour="#4a1a05" />
    </>
  ),
};

export function LegalArt({ name, className = "" }: { name: LegalArtName; className?: string }) {
  return (
    <svg viewBox="40 0 300 280" aria-hidden="true" focusable="false" className={`overflow-visible ${className}`}>
      <defs>
        <filter id="kx-legal-shadow" x="-30%" y="-20%" width="160%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#1b2a5c" floodOpacity="0.14" />
        </filter>
      </defs>
      {ART[name]}
    </svg>
  );
}
