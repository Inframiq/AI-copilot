import { Bar, GREY, LIFT, NAVY, PAPER } from "@/components/dashboard/scenes";

const COBALT = "#2952ff";
const SKY = "#9db8ff";
const CHIP = "#e3eaff";
const GOLD = "#ffc145";

/**
 * Premium's picture (the user, 2026-12-20: the plans page and checkout were
 * "only text"): what a month of Premium is for - a tailored résumé with its
 * score, another behind it, a cover letter in its envelope and an interview
 * question. Drawn for the navy `.pr-stage`, in the Dashboard's paper-and-ink
 * style (components/dashboard/scenes). Decorative only.
 */
export function PremiumScene({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 200 150"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-auto overflow-visible ${className}`}
    >
      {/* Another résumé, behind. */}
      <g transform="rotate(-10 72 84)" style={{ filter: LIFT }}>
        <rect x="30" y="30" width="84" height="108" rx="9" fill={PAPER} />
        <Bar x={42} y={43} w={38} h={6} fill={NAVY} />
        <Bar x={42} y={55} w={24} />
        <Bar x={42} y={71} w={58} />
        <Bar x={42} y={81} w={50} />
        <Bar x={42} y={91} w={56} />
        <Bar x={42} y={107} w={46} />
        <Bar x={42} y={117} w={54} />
      </g>
      {/* The tailored one, with its score. */}
      <g transform="rotate(7 136 78)" style={{ filter: LIFT }}>
        <rect x="90" y="14" width="92" height="120" rx="9" fill={PAPER} />
        <Bar x={102} y={28} w={44} h={6} fill={NAVY} />
        <Bar x={102} y={40} w={28} />
        <rect x="102" y="53" width="30" height="11" rx="5.5" fill={CHIP} />
        <rect x="136" y="53" width="34" height="11" rx="5.5" fill={CHIP} />
        <Bar x={102} y={74} w={66} />
        <Bar x={102} y={84} w={56} />
        <Bar x={102} y={94} w={62} />
        <circle cx="158" cy="115" r="11" stroke={GREY} strokeWidth={4} />
        <circle
          cx="158"
          cy="115"
          r="11"
          stroke={COBALT}
          strokeWidth={4}
          strokeDasharray="58 100"
          transform="rotate(-90 158 115)"
        />
        <path d="m153.5 115 3 3 5.5-6" stroke={COBALT} strokeWidth={2.5} />
      </g>
      {/* The cover letter, in its envelope. */}
      <g transform="rotate(-7 44 122)" style={{ filter: LIFT }}>
        <rect x="6" y="100" width="72" height="44" rx="6" fill={PAPER} />
        <path d="m9 103 33 22 33-22" stroke={SKY} strokeWidth={3} />
      </g>
      {/* An interview question. */}
      <g style={{ filter: LIFT }}>
        <path d="M44 2h40a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8H62l-9 8v-8h-9a8 8 0 0 1-8-8V10a8 8 0 0 1 8-8Z" fill={COBALT} />
        <circle cx="53" cy="17" r="2.6" fill={PAPER} />
        <circle cx="64" cy="17" r="2.6" fill={PAPER} />
        <circle cx="75" cy="17" r="2.6" fill={PAPER} />
      </g>
      {/* Sparkles. */}
      <path d="M17 26l2.6 7 7 2.6-7 2.6-2.6 7-2.6-7-7-2.6 7-2.6Z" fill={GOLD} />
      <path d="M190 2l1.7 4.6 4.6 1.7-4.6 1.7-1.7 4.6-1.7-4.6-4.6-1.7 4.6-1.7Z" fill={GOLD} />
    </svg>
  );
}
