/** What a mark on a chart says when it is pointed at or focused. `at` is its
 *  place across the chart, 0 to 100: at either end it opens inwards. */
export function Tip({ at, className = "", children }: { at: number; className?: string; children: React.ReactNode }) {
  const side = at < 25 ? "left-0" : at > 75 ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <span
      className={`pointer-events-none absolute bottom-full z-20 mb-2 hidden w-max max-w-[200px] flex-col rounded-lg bg-inverse-surface px-3 py-2 text-left text-caption font-normal text-inverse-on-surface shadow-lg group-hover:flex group-focus-visible:flex ${side} ${className}`}
    >
      {children}
    </span>
  );
}
