/**
 * The pictures on the Dashboard's quick actions: each a close-up of the work
 * it opens, large enough to run off the card's corner. White paper, navy ink,
 * and the card's own `--accent` (its pale partner is `--wash`).
 *
 * `data-act` marks the part that answers when the card is hovered
 * (app/globals.css).
 */
export const NAVY = "var(--color-on-primary-fixed)";
const ACCENT = "var(--accent)";
const WASH = "var(--wash)";
export const GREY = "#dfe3ee";
export const PAPER = "#ffffff";

function Scene({ children }: { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 176 140"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-auto w-full overflow-visible"
    >
      {children}
    </svg>
  );
}

export const Bar = ({ x, y, w, h = 5, fill = GREY }: { x: number; y: number; w: number; h?: number; fill?: string }) => (
  <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} />
);

/** Paper lies on the card: one soft shadow, the same for every sheet. */
export const LIFT = "drop-shadow(0 6px 10px rgb(11 31 92 / 0.13))";

/** JD Analyzer: the posting's skills, one of them under the lens. */
export function AnalyzeScene() {
  return (
    <Scene>
      <g transform="rotate(-7 90 90)" style={{ filter: LIFT }}>
        <rect x="36" y="14" width="106" height="150" rx="11" fill={PAPER} />
        <Bar x={50} y={30} w={50} h={7} fill={NAVY} />
        <Bar x={50} y={43} w={32} />
        <rect x="50" y="59" width="34" height="15" rx="7.5" fill={WASH} />
        <rect x="89" y="59" width="40" height="15" rx="7.5" fill={WASH} />
        <rect x="50" y="80" width="42" height="15" rx="7.5" fill={WASH} />
        <rect x="97" y="80" width="30" height="15" rx="7.5" fill={WASH} />
        <Bar x={50} y={108} w={74} />
        <Bar x={50} y={119} w={60} />
        <Bar x={50} y={130} w={70} />
      </g>
      <g data-act="scene-scan">
        <path d="m143 103 19 19" stroke={NAVY} strokeWidth={10} />
        <g style={{ filter: LIFT }}>
          <circle cx="122" cy="80" r="29" fill={PAPER} stroke={ACCENT} strokeWidth={6} />
        </g>
        <rect x="102" y="70" width="40" height="20" rx="10" fill={ACCENT} />
        <path d="m109.5 80 3.5 3.5 6-7" stroke={PAPER} strokeWidth={2.75} />
        <Bar x={124} y={78} w={11} h={4} fill={PAPER} />
      </g>
    </Scene>
  );
}

/** Resume Builder: a page taking shape, with room for one more part. */
export function CreateScene() {
  return (
    <Scene>
      <g transform="rotate(9 100 110)" style={{ filter: LIFT }}>
        <rect x="56" y="18" width="104" height="150" rx="11" fill={PAPER} opacity="0.75" />
      </g>
      <g data-act="scene-rise">
        <g transform="rotate(-5 90 90)" style={{ filter: LIFT }}>
          <rect x="36" y="14" width="106" height="150" rx="11" fill={PAPER} />
          <circle cx="60" cy="40" r="11" fill={WASH} />
          <circle cx="60" cy="37" r="3.75" fill={ACCENT} />
          <path d="M53.5 46.5a6.75 6.75 0 0 1 13 0" fill={ACCENT} />
          <Bar x={79} y={32} w={48} h={7} fill={NAVY} />
          <Bar x={79} y={45} w={32} />
          <Bar x={49} y={64} w={28} h={6} fill={ACCENT} />
          <Bar x={49} y={77} w={80} />
          <Bar x={49} y={87} w={66} />
          <Bar x={49} y={104} w={34} h={6} fill={ACCENT} />
          <Bar x={49} y={117} w={76} />
          <Bar x={49} y={127} w={58} />
        </g>
      </g>
      <g style={{ filter: LIFT }}>
        <circle cx="143" cy="96" r="20" fill={ACCENT} stroke={PAPER} strokeWidth={4} />
        <path data-act="turn" d="M143 88v16M135 96h16" stroke={PAPER} strokeWidth={4} />
      </g>
    </Scene>
  );
}

/** ATS Checker: the dial, well up. */
export function ScoreScene() {
  const arc = "M44 92a52 52 0 0 1 104 0";
  return (
    <Scene>
      <g style={{ filter: LIFT }}>
        <rect x="22" y="18" width="210" height="170" rx="16" fill={PAPER} />
      </g>
      <path d={arc} stroke={WASH} strokeWidth={15} />
      <path d={arc} pathLength={100} strokeDasharray="76 100" stroke={ACCENT} strokeWidth={15} />
      <g data-act="scene-needle">
        <path d="m96 92 23-27" stroke={NAVY} strokeWidth={6} />
      </g>
      <circle cx="96" cy="92" r="8.5" fill={NAVY} />
      <circle cx="96" cy="92" r="3" fill={PAPER} />
      <circle cx="50" cy="122" r="7.5" fill={ACCENT} />
      <path d="m46.8 122 2.3 2.3 4.2-4.7" stroke={PAPER} strokeWidth={2.25} />
      <Bar x={64} y={119} w={74} h={6} />
    </Scene>
  );
}

/** Interview Center: the question, and an answer said out loud. */
export function PracticeScene() {
  const voice = [10, 20, 13, 26, 16, 24, 12, 18, 9];
  return (
    <Scene>
      <g style={{ filter: LIFT }}>
        <path
          d="M34 14h92a16 16 0 0 1 16 16v22a16 16 0 0 1-16 16H52L36 82V68h-2a16 16 0 0 1-16-16V30a16 16 0 0 1 16-16Z"
          fill={PAPER}
        />
      </g>
      <circle cx="42" cy="41" r="12" fill={WASH} />
      <path d="M38.5 37.8a3.6 3.6 0 1 1 5.3 3.2c-1.3.7-1.8 1.3-1.8 2.4" stroke={ACCENT} strokeWidth={2.4} />
      <circle cx="42" cy="47.3" r="1.5" fill={ACCENT} />
      <Bar x={62} y={31} w={62} h={7} fill={NAVY} />
      <Bar x={62} y={45} w={42} h={6} />
      <g data-act="scene-reply" style={{ filter: LIFT }}>
        <path
          d="M56 74h88a16 16 0 0 1 16 16v31a3 3 0 0 1-3 3H56a16 16 0 0 1-16-16V90a16 16 0 0 1 16-16Z"
          fill={ACCENT}
        />
        {voice.map((h, i) => (
          <rect key={i} x={59 + i * 9.5} y={99 - h / 2} width="4.5" height={h} rx="2.25" fill={PAPER} />
        ))}
      </g>
    </Scene>
  );
}

/** Resume Builder: a PDF going in. */
export function UploadScene() {
  return (
    <Scene>
      <g transform="rotate(-5 90 90)" style={{ filter: LIFT }}>
        <rect x="36" y="14" width="106" height="150" rx="11" fill={PAPER} />
        <Bar x={50} y={31} w={52} h={7} fill={NAVY} />
        <Bar x={50} y={44} w={34} />
        <Bar x={50} y={62} w={26} h={6} fill={ACCENT} />
        <Bar x={50} y={75} w={78} />
        <Bar x={50} y={85} w={64} />
        <Bar x={50} y={102} w={32} h={6} fill={ACCENT} />
        <Bar x={50} y={115} w={74} />
        <Bar x={50} y={125} w={56} />
      </g>
      <g data-act="scene-rise" style={{ filter: LIFT }}>
        <circle cx="143" cy="92" r="20" fill={ACCENT} stroke={PAPER} strokeWidth={4} />
        <path d="M143 101V83.5M135.5 90.5l7.5-7.5 7.5 7.5" stroke={PAPER} strokeWidth={4} />
      </g>
    </Scene>
  );
}

/** Interview Center, Technical: the work itself, with its parts turning. */
export function TechnicalScene() {
  return (
    <Scene>
      <g transform="rotate(-5 90 90)" style={{ filter: LIFT }}>
        <rect x="28" y="20" width="124" height="130" rx="12" fill={PAPER} />
        <Bar x={42} y={35} w={46} h={7} fill={NAVY} />
        <Bar x={42} y={48} w={30} />
        <rect x="42" y="88" width="14" height="40" rx="4" fill={WASH} />
        <rect x="62" y="74" width="14" height="54" rx="4" fill={ACCENT} />
        <rect x="82" y="94" width="14" height="34" rx="4" fill={WASH} />
        <rect x="102" y="64" width="14" height="64" rx="4" fill={NAVY} />
      </g>
      <g style={{ filter: LIFT }}>
        <circle cx="138" cy="92" r="23" fill={ACCENT} stroke={PAPER} strokeWidth={4} />
        <g data-act="turn" stroke={PAPER} strokeWidth={4.5}>
          <circle cx="138" cy="92" r="6.5" />
          <path d="M138 78.5v4.5M138 101v4.5M124.5 92h4.500M147 92h4.500M128.5 82.500l3.2 3.200M144.3 98.300l3.2 3.200M147.5 82.500l-3.2 3.200M131.7 98.300l-3.2 3.2" />
        </g>
      </g>
    </Scene>
  );
}

/** Interview Center, Behavioral: two people, and the story one is telling. */
export function BehavioralScene() {
  const person = (cx: number, cy: number, fill: string) => (
    <g fill={fill}>
      <circle cx={cx} cy={cy} r="15" />
      <path d={`M${cx - 27} ${cy + 60}v-14a27 27 0 0 1 54 0v14Z`} />
    </g>
  );
  return (
    <Scene>
      {person(126, 86, WASH)}
      {person(126, 86, "rgb(11 31 92 / 0.18)")}
      {person(78, 96, ACCENT)}
      <g data-act="scene-reply" style={{ filter: LIFT }}>
        <path
          d="M62 12h84a14 14 0 0 1 14 14v22a14 14 0 0 1-14 14H98L84 74V62H62a14 14 0 0 1-14-14V26a14 14 0 0 1 14-14Z"
          fill={PAPER}
        />
        <path
          d="m66 27.5 3 6.1 6.7 1-4.9 4.7 1.2 6.7-6-3.2-6 3.2 1.2-6.7-4.9-4.7 6.7-1Z"
          fill={ACCENT}
        />
        <Bar x={84} y={28} w={58} h={7} fill={NAVY} />
        <Bar x={84} y={41} w={38} h={6} />
      </g>
    </Scene>
  );
}

/** Interview Center, HR & Culture: the place, and whether it suits. */
export function CultureScene() {
  return (
    <Scene>
      <g style={{ filter: LIFT }}>
        <rect x="92" y="46" width="56" height="110" rx="8" fill={WASH} />
        <rect x="40" y="20" width="70" height="136" rx="10" fill={PAPER} />
      </g>
      {[36, 58, 80, 102].map((y, i) => (
        <g key={y}>
          {[52, 68, 84].map((x, n) => (
            <rect key={x} x={x} y={y} width="11" height="13" rx="3" fill={(i + n) % 4 === 1 ? ACCENT : i === 0 && n === 2 ? NAVY : GREY} />
          ))}
        </g>
      ))}
      <rect x="66" y="124" width="18" height="30" rx="4" fill={NAVY} />
      <g data-act="scene-rise" style={{ filter: LIFT }}>
        <circle cx="136" cy="88" r="23" fill={ACCENT} stroke={PAPER} strokeWidth={4} />
        <path d="M136 100c-7.5-5-11.5-9.2-11.5-14.200a6.2 6.2 0 0 1 11.5-3.2 6.2 6.2 0 0 1 11.5 3.200c0 5-4 9.2-11.5 14.200Z" fill={PAPER} />
      </g>
    </Scene>
  );
}
