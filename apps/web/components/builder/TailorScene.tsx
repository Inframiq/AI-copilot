import { Collar, HANGER, INK, RailDefs, SHIRT, SHIRT_NECK } from "@/components/auth/WardrobeArt";

/** What the tailor is doing. Each keeps what the ones before it left behind. */
export type TailorMoment = "read" | "measure" | "stitch" | "check" | "score";
const ORDER: TailorMoment[] = ["read", "measure", "stitch", "check", "score"];

const BLUE = "#2952ff";
const THREAD = "#8fa6ff";
/** The résumé's points: where each starts, and how long it is. */
const POINTS = [
  { y: 150, w: 112 },
  { y: 174, w: 94 },
  { y: 198, w: 106 },
  { y: 222, w: 80 },
];
const LEFT = -72;

/**
 * Tailoring, as a tailor would do it. The job hangs on the rail beside the
 * résumé: it is read, the résumé is measured against it, its points are
 * stitched again, each one is looked over, and the finished piece gets its
 * bow tie and a tag. Decoration: the steps beside it say the same in words.
 */
export function TailorScene({ moment, className = "" }: { moment: TailorMoment; className?: string }) {
  const at = ORDER.indexOf(moment);
  const measured = at >= 1;
  const stitched = at > 2;
  return (
    <svg viewBox="0 0 400 420" aria-hidden="true" focusable="false" data-moment={moment} className={`overflow-visible ${className}`}>
      <RailDefs />
      <defs>
        <clipPath id="tl-job"><rect x="-58" y="62" width="116" height="156" rx="10" /></clipPath>
        <linearGradient id="tl-light" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={BLUE} stopOpacity="0" />
          <stop offset="1" stopColor={BLUE} stopOpacity="0.28" />
        </linearGradient>
        {POINTS.map(({ y, w }, i) => (
          <clipPath key={y} id={`tl-seam-${i}`}>
            <rect className="tl-seam" data-seam={i} x={LEFT - 2} y={y - 6} width={w + 4} height="12" />
          </clipPath>
        ))}
      </defs>

      {/* The rail, in from the stage's left edge, as beside sign-in */}
      <rect x="-1200" y="18" width="1590" height="8" rx="4" fill="#8d9be6" />
      <circle cx="390" cy="22" r="9" fill="#c5d0ff" />

      {/* The job, clipped to the rail */}
      <g transform="translate(74 22)">
        <g className="kx-sway" style={{ animationDelay: "-1.4s" }}>
          <path d="M-30 4V66M30 4V66" stroke="#c5d0ff" strokeWidth="2" />
          <rect x="-58" y="62" width="116" height="156" rx="10" fill="#fff" filter="url(#kx-cloth)" />
          <g fill="#ffb020">
            <rect x="-38" y="52" width="16" height="20" rx="4" />
            <rect x="22" y="52" width="16" height="20" rx="4" />
          </g>
          <rect x="-42" y="88" width="56" height="9" rx="4.5" fill={INK} />
          {/* The words that matter, marked as they are read */}
          <g fill="#ffe08a">
            {[[-46, 111, 62], [-20, 147, 62], [-46, 183, 50]].map(([x, y, w], i) => (
              <rect key={y} className={at === 0 ? "tl-mark" : undefined} style={{ animationDelay: `${0.7 + i * 0.75}s` }} x={x} y={y} width={w} height="14" rx="4" />
            ))}
          </g>
          <g fill="#b9c0cd">
            <rect x="-42" y="115" width="84" height="6" rx="3" />
            <rect x="-42" y="133" width="68" height="6" rx="3" />
            <rect x="-42" y="151" width="80" height="6" rx="3" />
            <rect x="-42" y="169" width="60" height="6" rx="3" />
            <rect x="-42" y="187" width="74" height="6" rx="3" />
          </g>
          {at === 0 && (
            <g clipPath="url(#tl-job)">
              <g className="tl-read">
                <rect x="-58" y="32" width="116" height="30" fill="url(#tl-light)" />
                <rect x="-58" y="60" width="116" height="2.5" fill={BLUE} />
              </g>
            </g>
          )}
        </g>
      </g>

      {/* The résumé on its hanger */}
      <g transform="translate(262 22) scale(1.1)">
        <g className="kx-sway" style={{ animationDuration: "4.4s" }}>
          <path d={HANGER.hook} fill="none" stroke="#dfe5ff" strokeWidth="4" strokeLinecap="round" />
          <path d={HANGER.shoulders} stroke="#d9a868" strokeWidth="9" strokeLinecap="round" />
          <path d={SHIRT_NECK} fill="#dfe3ea" />
          <path d={SHIRT} fill="#fff" filter="url(#kx-cloth)" />
          <Collar />

          <rect x={LEFT} y="122" width="58" height="9" rx="4.5" fill={INK} />
          {POINTS.map(({ y, w }, i) => (
            <g key={y}>
              <rect x={LEFT} y={y - 3} width={w} height="6" rx="3" fill="#d9dde5" />
              {at >= 2 && (
                <g clipPath={stitched ? undefined : `url(#tl-seam-${i})`}>
                  <rect x={LEFT - 2} y={y - 5} width={w + 4} height="10" fill="#fff" />
                  <path d={`M${LEFT + 2} ${y}H${LEFT + w}`} stroke={BLUE} strokeWidth="5.500" strokeLinecap="round" strokeDasharray="9 8" />
                </g>
              )}
            </g>
          ))}
          {/* Its skills light up where the job asks for them */}
          {[[LEFT, 42], [LEFT + 49, 52], [LEFT + 108, 36]].map(([x, w], i) => (
            <g key={x}>
              <rect x={x} y="252" width={w} height="20" rx="10" fill="#e6e9f0" />
              {measured && i < 2 && (
                <rect className="tl-pop" style={{ animationDelay: `${0.8 + i * 0.7}s` }} x={x} y="252" width={w} height="20" rx="10" fill={BLUE} />
              )}
            </g>
          ))}

          {moment === "measure" && (
            <g className="tl-measure">
              <path className="tl-tape" pathLength={1} d="M-122 138Q0 162 122 134" fill="none" stroke="#ffc53d" strokeWidth="20" />
              <path className="tl-ticks" d="M-118 133Q0 156 118 129" fill="none" stroke="#7a5200" strokeWidth="8" strokeDasharray="2 10" />
            </g>
          )}

          {moment === "stitch" && (
            <g className="tl-needle">
              <g className="tl-bob">
                {/* Its point is at (0,0), on the seam; the thread trails from the eye */}
                <path d="M52 -50C76 -78 96 -44 76 -30 58 -18 60 4 84 2" fill="none" stroke={THREAD} strokeWidth="3" strokeLinecap="round" />
                <path d="M0 0 48 -54Q56 -60 57 -50L52 -44Z" fill="#f3f5fa" stroke="#79829a" strokeWidth="2" strokeLinejoin="round" />
                <path d="M47 -45 52 -51" stroke="#79829a" strokeWidth="3" strokeLinecap="round" />
              </g>
            </g>
          )}

          {at >= 3 && POINTS.map(({ y }, i) => (
            <g key={y} transform={`translate(62 ${y})`}>
              <g className={moment === "check" ? "tl-pop" : undefined} style={{ animationDelay: `${0.6 + i * 1.3}s` }}>
                <circle r="9" fill="#12a67c" />
                <path d="M-4 0.500 -1 3.500 4.500 -3" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </g>
          ))}
          {moment === "check" && (
            <g className="tl-glass">
              <path d="M20 20 46 46" stroke={INK} strokeWidth="10" strokeLinecap="round" />
              <circle r="27" fill="#dfe8ff" fillOpacity="0.45" stroke={INK} strokeWidth="6" />
              <path d="M-15 -8Q-10 -17 0 -18" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
            </g>
          )}

          {moment === "score" && (
            <>
              <g transform="translate(0 92)">
                <g className="tl-pop" style={{ animationDelay: "0.2s" }}>
                  <path d="M0 0-30 -15Q-35 -16 -35 -10V10Q-35 16 -30 15ZM0 0 30 -15Q35 -16 35 -10V10Q35 16 30 15Z" fill={BLUE} />
                  <rect x="-8" y="-9" width="16" height="18" rx="5" fill="#1c3bd1" />
                </g>
              </g>
              <g transform="translate(58 300)">
                <g className="tl-tag">
                  <path d="M0 -6V14" stroke="#c5d0ff" strokeWidth="2.500" />
                  <circle cy="44" r="33" fill="#fff" filter="url(#kx-cloth)" />
                  <circle cy="44" r="24" fill="none" stroke="#e6e9f0" strokeWidth="7" />
                  <circle className="tl-ring" cy="44" r="24" pathLength={1} fill="none" stroke="#12a67c" strokeWidth="7" strokeLinecap="round" transform="rotate(-90 0 44)" />
                  <g fill={INK}>
                    <ellipse cx="-6" cy="41" rx="2" ry="2.800" />
                    <ellipse cx="6" cy="41" rx="2" ry="2.800" />
                  </g>
                  <path d="M-5 48Q0 53 5 48" fill="none" stroke={INK} strokeWidth="2.400" strokeLinecap="round" />
                </g>
              </g>
            </>
          )}
        </g>
      </g>

      {/* Thread from the job's words to the résumé's, while it is measured */}
      {moment === "measure" && (
        <g className="tl-threads" fill="none" stroke="#ffd970" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 9">
          <path d="M98 140C150 118 150 190 180 187" />
          <path d="M122 176C160 180 140 320 184 310" />
        </g>
      )}
    </svg>
  );
}
