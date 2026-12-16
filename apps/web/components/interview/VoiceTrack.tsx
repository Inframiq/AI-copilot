// A spoken line's rise and fall, repeated: the same bars every time.
const SHAPE = [38, 62, 46, 88, 70, 100, 58, 80, 44, 66, 92, 52, 74, 36, 84, 60, 96, 48];

/**
 * How far practice has got, as a recording that fills in: each question is a
 * few bars of it, coloured once it has been said out loud. `activeId` marks
 * the one on screen.
 */
export function VoiceTrack({
  questions,
  activeId,
  className = "h-14",
}: {
  questions: { id: string; practiced_at: string | null }[];
  activeId?: string;
  className?: string;
}) {
  const bars = questions.length <= 4 ? 20 : questions.length <= 7 ? 7 : questions.length <= 12 ? 4 : 2;
  return (
    <div aria-hidden className={`flex items-center gap-[3px] sm:gap-1.5 ${className}`}>
      {questions.map((q, i) => (
        <span key={q.id} className="relative flex h-full flex-1 items-center gap-[2px] sm:gap-[3px]">
          {Array.from({ length: bars }, (_, b) => (
            <span
              key={b}
              className={`max-w-[7px] flex-1 ${b >= 12 ? "max-sm:hidden" : ""} rounded-full transition-colors duration-500 ${
                q.id === activeId ? "bg-on-primary-fixed" : q.practiced_at ? "bg-[#e07a2c]" : "bg-[#f0cfae]"
              }`}
              style={{
                height: `${SHAPE[(i * bars + b) % SHAPE.length]}%`,
                transitionDelay: `${b * 25}ms`,
              }}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
