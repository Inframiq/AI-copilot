/** A résumé's ATS score in a list row: the number, with a bar from sm up. */
export function ScoreMeter({ score }: { score: number }) {
  return (
    <span className="flex shrink-0 items-center gap-sm" title={`ATS score ${score}%`}>
      <span aria-hidden className="hidden h-1 w-16 overflow-hidden rounded-full bg-surface-container-high sm:block">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${score}%` }} />
      </span>
      <span className="w-9 text-right text-label-md font-semibold tabular text-on-surface">{score}%</span>
    </span>
  );
}
