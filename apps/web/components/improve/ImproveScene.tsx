import { Bar, GREY, LIFT, NAVY, PAPER } from "@/components/dashboard/scenes";

const TEAL = "#0f968e";
const WASH = "#c9ebe8";

/** Improve Resume's picture: a page with one point lifted out of it,
 * reworded. `over` is a file held above it: the page rises to take it. */
export function ImproveScene({ over = false, className = "" }: { over?: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 420 300" fill="none" strokeLinecap="round" strokeLinejoin="round" className={`overflow-visible ${className}`}>
      <g className={`transition-transform duration-300 motion-reduce:transition-none ${over ? "-translate-y-3" : ""}`}>
        <g transform="rotate(-5 170 170)">
          <rect x="66" y="22" width="216" height="310" rx="16" fill={PAPER} style={{ filter: LIFT }} />
          <Bar x={90} y={48} w={104} h={11} fill={NAVY} />
          <Bar x={90} y={68} w={66} h={7} />
          <Bar x={90} y={100} w={58} h={9} fill={TEAL} />
          <Bar x={90} y={122} w={164} h={7} />
          <Bar x={90} y={137} w={128} h={7} />
          <rect x="82" y="158" width="184" height="46" rx="9" fill={WASH} opacity="0.55" />
          <Bar x={90} y={222} w={150} h={7} />
          <Bar x={90} y={237} w={118} h={7} />
          <Bar x={90} y={264} w={48} h={9} fill={TEAL} />
          <Bar x={90} y={285} w={156} h={7} />
        </g>
      </g>
      <g transform="rotate(-2 270 180)">
        <rect x="150" y="146" width="244" height="76" rx="15" fill={PAPER} style={{ filter: LIFT }} />
        <circle cx="181" cy="184" r="14" fill={TEAL} />
        <path d="m174.500 184.500 4.500 4.500 8.500-9.500" stroke={PAPER} strokeWidth={4} />
        <Bar x={207} y={170} w={64} h={9} fill={NAVY} />
        <Bar x={277} y={170} w={92} h={9} fill={GREY} />
        <Bar x={207} y={190} w={118} h={9} fill={GREY} />
        <Bar x={331} y={190} w={34} h={9} fill={TEAL} />
      </g>
    </svg>
  );
}
