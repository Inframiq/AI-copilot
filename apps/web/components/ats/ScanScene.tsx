import { Bar, GREY, LIFT, NAVY, PAPER } from "@/components/dashboard/scenes";

const SKY = "#0b87d6";
const WASH = "#cde9f9";

/**
 * The ATS Checker's picture: a résumé under the scanner's light, and the dial
 * it moves. `over` is a file held above it: the page lifts to take it. The
 * dial shows no number, because nothing has been scored.
 */
export function ScanScene({ over = false, className = "" }: { over?: boolean; className?: string }) {
  const arc = "M262 196a58 58 0 0 1 116 0";
  return (
    <svg
      aria-hidden
      viewBox="0 0 420 300"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`overflow-visible ${className}`}
    >
      <g className={`transition-transform duration-300 ${over ? "-translate-y-3" : ""}`}>
        <g transform="rotate(-5 150 170)">
          <rect x="52" y="22" width="206" height="300" rx="16" fill={PAPER} style={{ filter: LIFT }} />
          <clipPath id="ats-scan-page">
            <rect x="52" y="22" width="206" height="300" rx="16" />
          </clipPath>
          <circle cx="92" cy="62" r="17" fill={WASH} />
          <circle cx="92" cy="57.5" r="6" fill={SKY} />
          <path d="M81.5 72a10.5 10.5 0 0 1 21 0" fill={SKY} />
          <Bar x={122} y={50} w={92} h={11} fill={NAVY} />
          <Bar x={122} y={69} w={62} h={7} />
          {[104, 178].map((y) => (
            <g key={y}>
              <Bar x={75} y={y} w={54} h={9} fill={SKY} />
              <Bar x={75} y={y + 20} w={160} h={7} />
              <Bar x={75} y={y + 34} w={138} h={7} />
              <Bar x={75} y={y + 48} w={150} h={7} />
            </g>
          ))}
          <Bar x={75} y={252} w={48} h={9} fill={SKY} />
          <Bar x={75} y={272} w={152} h={7} />
          <g clipPath="url(#ats-scan-page)">
            <g className="ats-sweep">
              <rect x="52" y="-40" width="206" height="62" fill="url(#ats-scan-light)" />
              <rect x="52" y="20" width="206" height="3.5" fill={SKY} />
            </g>
          </g>
        </g>
      </g>
      <g style={{ filter: LIFT }}>
        <rect x="236" y="112" width="168" height="126" rx="20" fill={PAPER} />
      </g>
      <path d={arc} stroke={WASH} strokeWidth={17} />
      <path d={arc} pathLength={100} strokeDasharray="72 100" stroke={SKY} strokeWidth={17} />
      <g className="ats-needle">
        <path d="m320 196 25-31" stroke={NAVY} strokeWidth={7} />
      </g>
      <circle cx="320" cy="196" r="10" fill={NAVY} />
      <circle cx="320" cy="196" r="3.5" fill={PAPER} />
      <Bar x={282} y={217} w={76} h={7} fill={GREY} />
      <defs>
        <linearGradient id="ats-scan-light" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={SKY} stopOpacity="0" />
          <stop offset="1" stopColor={SKY} stopOpacity="0.28" />
        </linearGradient>
      </defs>
    </svg>
  );
}
