/**
 * The interviewer's side of the conversation: the question, in a speech
 * bubble on the dark stage. The Interview Center shows the next one to
 * answer; the practice page, the one being answered.
 */
export function Stage({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <div className={`ic-stage relative flex flex-col text-white ${className}`}>{children}</div>;
}

export function Asks({
  from,
  status,
  children,
}: {
  /** Where the question came from. */
  from: React.ReactNode;
  status?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="cl-address relative rounded-2xl bg-white p-md text-on-primary-fixed shadow-xl sm:rounded-3xl sm:p-lg">
      {/* The bubble's tail. */}
      <svg aria-hidden viewBox="0 0 34 20" className="absolute -bottom-[17px] left-7 w-[34px] text-white sm:left-9">
        <path d="M0 0h34C28 9 16 17 3 20 7 14 6 7 0 0Z" fill="currentColor" />
      </svg>
      <div className="flex gap-3 sm:gap-md">
        <span
          aria-hidden
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#fdeedd] font-display text-[20px] font-bold text-[#c9651c] sm:h-12 sm:w-12 sm:text-[26px]"
        >
          ?
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-h-6 items-center justify-between gap-sm">
            <p className="min-w-0 text-label-sm font-medium text-on-surface-variant">{from}</p>
            {status}
          </div>
          <p className="mt-1 text-balance font-display text-[20px] font-semibold leading-[1.25] tracking-[-0.02em] sm:text-[27px]">
            {children}
          </p>
        </div>
      </div>
    </div>
  );
}

/** One short bar per question, filled once it is practised; `activeId` is the
 *  one on screen, in navy. */
export function Segments({
  questions,
  activeId,
  onDark = false,
}: {
  questions: { id: string; practiced_at: string | null }[];
  activeId?: string;
  onDark?: boolean;
}) {
  const done = onDark ? "bg-white" : "bg-primary";
  const todo = onDark ? "bg-white/25" : "bg-surface-container-high";
  return (
    <span aria-hidden className="flex w-full gap-1">
      {questions.map((q) => (
        <span
          key={q.id}
          className={`h-1.5 min-w-0 flex-1 rounded-full transition-colors duration-300 ${
            q.id === activeId ? "bg-on-primary-fixed" : q.practiced_at ? done : todo
          }`}
        />
      ))}
    </span>
  );
}
