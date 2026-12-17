import Image from "next/image";
import { FOCUS_RING } from "@/lib/focus";

/**
 * The interview itself: two people at a table by a window, the picture fading
 * into the brand's navy where the words are. The Interview Center names the
 * job here; the practice page, the question being answered.
 */
export function Room({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`relative isolate overflow-hidden bg-on-primary-fixed text-white ${className}`}>
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-56 md:inset-y-0 md:left-auto md:h-auto md:w-[58%]">
        <Image
          src="/photos/interview-by-window.jpg"
          alt=""
          fill
          preload
          sizes="(min-width: 768px) 60vw, 100vw"
          className="object-cover object-[30%_18%] md:object-[0%_18%]"
        />
        {/* Dark enough under the words for white text. */}
        <span className="absolute inset-0 bg-linear-to-t from-on-primary-fixed from-8% via-on-primary-fixed/60 via-34% to-transparent to-70% md:bg-linear-to-r md:from-on-primary-fixed md:from-0% md:via-on-primary-fixed/55 md:via-16% md:to-42%" />
      </div>
      {children}
    </div>
  );
}

/** One short bar per question, filled once it is practised; `activeId` is the
 *  one on screen. Takes the colour of the text around it. */
export function Segments({
  questions,
  activeId,
  className = "",
}: {
  questions: { id: string; practiced_at: string | null }[];
  activeId?: string;
  className?: string;
}) {
  return (
    <span aria-hidden className={`flex w-full gap-1 ${className}`}>
      {questions.map((q) => (
        <span
          key={q.id}
          className={`h-1.5 min-w-0 flex-1 rounded-full transition-[background-color,opacity] duration-300 ${
            q.id === activeId ? "bg-on-primary-fixed" : `bg-current ${q.practiced_at ? "" : "opacity-20"}`
          }`}
        />
      ))}
    </span>
  );
}

/** The topics as plain tabs: pick one and its questions are listed below. */
export function TopicTabs<T extends string>({
  topics,
  active,
  onPick,
}: {
  topics: { name: T; count: number }[];
  active: T;
  onPick: (name: T) => void;
}) {
  return (
    <div role="tablist" aria-label="Question topics" className="flex gap-md border-b border-line px-md sm:gap-lg sm:px-lg">
      {topics.map(({ name, count }) => {
        const on = name === active;
        return (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${name} (${count})`}
            disabled={count === 0}
            onClick={() => onPick(name)}
            className={`-mb-px flex h-12 items-center gap-xs whitespace-nowrap border-b-2 text-label-md transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING} ${
              on
                ? "border-primary font-semibold text-on-surface"
                : "border-transparent font-medium text-on-surface-variant enabled:hover:text-on-surface"
            }`}
          >
            {name}
            <span className="tabular font-normal text-on-surface-variant">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
