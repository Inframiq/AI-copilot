/**
 * The wide pictures in KripaX's empty pages (EmptyStage). Each is a table
 * top seen straight on, as tall as its stage and centred: cut off evenly at
 * the sides where the space is narrow, so what matters is in the middle 300.
 *
 * `--accent`, `--wash` and `--ground` come from the stage.
 */
import { Bar, GREY, LIFT, NAVY, PAPER } from "@/components/dashboard/scenes";

const ACCENT = "var(--accent)";
const WASH = "var(--wash)";
const HAVE = "#b9ecca";
const NEED = "#ffdfa3";

function Wide({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 640 240"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="absolute left-1/2 top-0 h-full w-auto max-w-none -translate-x-1/2 overflow-visible"
    >
      {children}
    </svg>
  );
}

/** A faint sheet at the side of the table. */
const Ghost = ({ x, y, turn }: { x: number; y: number; turn: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`} opacity="0.6">
    <rect width="120" height="170" rx="10" fill={PAPER} />
    <Bar x={16} y={18} w={52} h={7} fill={WASH} />
    <Bar x={16} y={36} w={86} fill={WASH} />
    <Bar x={16} y={48} w={70} fill={WASH} />
    <Bar x={16} y={60} w={80} fill={WASH} />
  </g>
);

/**
 * JD Analyzer: a posting with a highlighter drawn through its skills.
 * `reading`: the strokes are drawn again and again while a posting is read.
 */
export function PostingScene({ reading = false }: { reading?: boolean }) {
  const strokes: [number, number, number, string][] = [
    [262, 92, 62, HAVE],
    [340, 92, 34, NEED],
    [246, 126, 50, HAVE],
    [298, 160, 78, HAVE],
    [246, 194, 44, NEED],
  ];
  return (
    <Wide>
      <Ghost x={62} y={74} turn={-9} />
      <Ghost x={474} y={50} turn={10} />
      <g style={{ filter: LIFT }}>
        <rect x="222" y="26" width="196" height="250" rx="13" fill={PAPER} />
      </g>
      <Bar x={242} y={46} w={88} h={9} fill={NAVY} />
      <Bar x={242} y={62} w={52} />
      {strokes.map(([x, y, w, fill], i) => (
        <rect
          key={y + "-" + x}
          x={x - 5}
          y={y - 8}
          width={w + 10}
          height="21"
          rx="4"
          fill={fill}
          className={reading ? "jd-scene-read" : "jd-scene-stroke"}
          style={{ animationDelay: `${i * (reading ? 420 : 160)}ms` }}
        />
      ))}
      {[
        [242, 92, 12],
        [262, 92, 62],
        [340, 92, 34],
        [382, 92, 16],
        [246, 126, 50],
        [304, 126, 90],
        [242, 160, 48],
        [298, 160, 78],
        [246, 194, 44],
        [298, 194, 84],
        [242, 222, 130],
      ].map(([x, y, w]) => (
        <Bar key={`${x}-${y}`} x={x} y={y} w={w} fill={strokes.some((s) => s[0] === x && s[1] === y) ? NAVY : GREY} />
      ))}
      <g className={reading ? "jd-scene-pen" : undefined}>
        <g transform="translate(380 168) rotate(-38)" style={{ filter: LIFT }}>
          <path d="M0-5 14-11v22L0 5Z" fill="#f4b740" />
          <path d="M14-13h16v26H14a3 3 0 0 1-3-3v-20a3 3 0 0 1 3-3Z" fill={NAVY} />
          <rect x="30" y="-15" width="96" height="30" rx="7" fill={ACCENT} />
          <rect x="30" y="-8" width="96" height="5" fill={PAPER} opacity="0.3" />
          <rect x="106" y="-15" width="20" height="30" rx="7" fill={NAVY} />
        </g>
      </g>
    </Wide>
  );
}

/** Cover Letters: a letter coming out of its envelope. */
export function LetterScene() {
  const Closed = ({ x, y, turn }: { x: number; y: number; turn: number }) => (
    <g transform={`translate(${x} ${y}) rotate(${turn})`} opacity="0.7">
      <rect width="150" height="94" rx="9" fill={PAPER} />
      <path d="m4 6 64 46a12 12 0 0 0 14 0l64-46" stroke={WASH} strokeWidth="3" />
    </g>
  );
  return (
    <Wide>
      <Closed x={34} y={108} turn={-11} />
      <Closed x={468} y={60} turn={9} />
      <path d="M204 122 308 48a20 20 0 0 1 24 0l104 74v92H204Z" fill={ACCENT} opacity="0.85" />
      <g style={{ filter: LIFT }}>
        <rect x="226" y="26" width="188" height="190" rx="10" fill={PAPER} />
      </g>
      <Bar x={246} y={46} w={66} h={8} fill={NAVY} />
      <Bar x={246} y={70} w={148} />
      <Bar x={246} y={83} w={138} />
      <Bar x={246} y={96} w={146} />
      <Bar x={246} y={109} w={92} />
      <Bar x={246} y={130} w={144} />
      <g style={{ filter: "drop-shadow(0 -3px 8px rgb(11 31 92 / 0.16))" }}>
        <path d="M204 126a6 6 0 0 1 10-5l92 66a24 24 0 0 0 28 0l92-66a6 6 0 0 1 10 5v134H204Z" fill="#4a6dff" />
      </g>
      <path d="m208 252 88-72M432 252l-88-72" stroke={PAPER} strokeWidth="2" opacity="0.35" />
    </Wide>
  );
}

/** Recent resumes: the first page, laid out and waiting. */
export function FirstPageScene() {
  return (
    <Wide>
      <Ghost x={70} y={46} turn={8} />
      <Ghost x={464} y={84} turn={-8} />
      <g style={{ filter: LIFT }}>
        <rect x="222" y="24" width="196" height="250" rx="13" fill={PAPER} />
      </g>
      <circle cx="256" cy="58" r="14" fill={WASH} />
      <Bar x={280} y={48} w={84} h={9} fill={NAVY} />
      <Bar x={280} y={64} w={56} />
      {[90, 142, 194].map((y, i) => (
        <g key={y}>
          <rect
            x="240"
            y={y}
            width="160"
            height="42"
            rx="8"
            stroke={i === 0 ? ACCENT : "#c3cadb"}
            strokeWidth="2"
            strokeDasharray="5 6"
          />
          <Bar x={254} y={y + 12} w={[58, 44, 66][i]} h={6} fill={i === 0 ? ACCENT : GREY} />
          <Bar x={254} y={y + 25} w={[104, 118, 92][i]} />
        </g>
      ))}
      <g transform="translate(352 118) rotate(-42)" style={{ filter: LIFT }}>
        <path d="M0 0 18-9v18Z" fill="#f2cfa4" />
        <path d="m0 0 7-3.5v7Z" fill={NAVY} />
        <rect x="18" y="-9" width="92" height="18" fill={ACCENT} />
        <rect x="18" y="-3" width="92" height="6" fill={PAPER} opacity="0.28" />
        <rect x="110" y="-9" width="9" height="18" fill={GREY} />
        <path d="M119-9h7a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6h-7Z" fill="#f08a7a" />
      </g>
    </Wide>
  );
}

/** Interview Center: the questions, held out like a hand of cards. */
export function QuestionCardsScene() {
  return (
    <Wide>
      {[-26, -13, 13, 26].map((turn) => (
        <g key={turn} transform={`rotate(${turn} 320 300)`} style={{ filter: LIFT }}>
          <rect x="256" y="42" width="128" height="176" rx="13" fill={Math.abs(turn) > 20 ? WASH : PAPER} />
          <Bar x={274} y={64} w={30} h={7} fill={Math.abs(turn) > 20 ? PAPER : WASH} />
        </g>
      ))}
      <g style={{ filter: LIFT }}>
        <rect x="248" y="30" width="144" height="200" rx="14" fill={PAPER} />
        <circle cx="282" cy="64" r="16" fill={ACCENT} />
        <path d="M277 60a5 5 0 1 1 7.4 4.4c-1.8 1-2.4 1.8-2.4 3.3" stroke={PAPER} strokeWidth="3" />
        <circle cx="282" cy="72.5" r="1.9" fill={PAPER} />
        <Bar x={266} y={96} w={106} h={8} fill={NAVY} />
        <Bar x={266} y={112} w={78} h={8} fill={NAVY} />
        <rect x="266" y="138" width="108" height="44" rx="12" fill="var(--ground)" />
        {[8, 18, 11, 24, 15, 21, 10, 16, 7].map((h, i) => (
          <rect key={i} x={278 + i * 10} y={160 - h / 2} width="4.5" height={h} rx="2.25" fill={ACCENT} />
        ))}
      </g>
    </Wide>
  );
}

/** Analytics: the score, month by month. */
export function TrendScene() {
  const tall = [46, 66, 58, 92, 112, 146];
  return (
    <Wide>
      {[60, 105, 150].map((y) => (
        <path key={y} d={`M-700 ${y}h2040`} stroke={PAPER} strokeWidth="2" />
      ))}
      {tall.map((h, i) => (
        <rect key={i} x={166 + i * 54} y={204 - h} width="36" height={h + 60} rx="8" fill={i === 5 ? ACCENT : PAPER} />
      ))}
      <path d="M184 140c34-26 48-12 74-22s44-34 72-42 52-12 124-44" stroke={NAVY} strokeWidth="5" />
      <circle cx="454" cy="32" r="9" fill={PAPER} stroke={NAVY} strokeWidth="5" />
    </Wide>
  );
}

/** Analytics: the weeks, with the days something was sent. */
export function CalendarScene() {
  const sent = [2, 5, 8, 9, 13, 15, 16, 18];
  return (
    <Wide>
      <Ghost x={62} y={60} turn={-9} />
      <Ghost x={466} y={54} turn={9} />
      <g style={{ filter: LIFT }}>
        <rect x="208" y="30" width="224" height="240" rx="14" fill={PAPER} />
      </g>
      <path d="M208 44a14 14 0 0 1 14-14h196a14 14 0 0 1 14 14v26H208Z" fill={ACCENT} />
      <path d="M262 20v22M378 20v22" stroke={NAVY} strokeWidth="8" />
      {Array.from({ length: 20 }, (_, i) => {
        const x = 226 + (i % 5) * 39;
        const y = 86 + Math.floor(i / 5) * 39;
        const on = sent.includes(i);
        return (
          <g key={i}>
            <rect x={x} y={y} width="31" height="31" rx="7" fill={on ? WASH : "#f0f2f7"} />
            {on && <path d={`m${x + 9} ${y + 16} 5 5 9-10`} stroke={NAVY} strokeWidth="3.5" />}
          </g>
        );
      })}
    </Wide>
  );
}

/** Analytics: the applications narrowing to an offer. */
export function FunnelScene() {
  return (
    <Wide>
      {[300, 224, 146, 76].map((w, i) => (
        <g key={w} style={{ filter: LIFT }}>
          <rect x={320 - w / 2} y={26 + i * 50} width={w} height="38" rx="19" fill={i === 3 ? ACCENT : PAPER} />
          {i < 3 ? (
            <Bar x={320 - w / 2 + 18} y={42 + i * 50} w={w * 0.36} h={6} fill={WASH} />
          ) : (
            <path d="m311 195 6 6 12-13" stroke={PAPER} strokeWidth="4" />
          )}
        </g>
      ))}
    </Wide>
  );
}
