import Image from "next/image";
import { BehavioralScene, CultureScene, TechnicalScene } from "@/components/dashboard/scenes";
import { TONES } from "@/components/dashboard/ActionTile";
import { CARD_LINK } from "@/components/ui/controls";

/**
 * The interview itself: two people at a table by a window, the picture fading
 * into the brand's navy where the words are. The Interview Center sets the
 * next question here; the practice page, the one being answered.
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

const TOPICS = {
  Technical: { tone: TONES.cobalt, scene: <TechnicalScene /> },
  Behavioral: { tone: TONES.violet, scene: <BehavioralScene /> },
  "HR & Culture": { tone: TONES.amber, scene: <CultureScene /> },
};

/** The topics as cards: pick one and its questions are listed below. */
export function TopicCards({
  topics,
  active,
  onPick,
}: {
  topics: { name: keyof typeof TOPICS; questions: { id: string; practiced_at: string | null }[] }[];
  active: string;
  onPick: (name: keyof typeof TOPICS) => void;
}) {
  return (
    <div role="tablist" aria-label="Question topics" className="grid grid-cols-3 gap-sm sm:gap-3">
      {topics.map(({ name, questions }) => {
        const n = questions.length;
        const on = name === active;
        return (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${name} (${n})`}
            disabled={n === 0}
            onClick={() => onPick(name)}
            style={TOPICS[name].tone}
            className={`group relative isolate flex h-[136px] min-w-0 flex-col items-start overflow-hidden rounded-2xl bg-(--ground) p-3 text-left sm:h-[148px] sm:p-lg ${
              on ? "ring-2 ring-(--accent) ring-offset-2" : ""
            } ${n === 0 ? "cursor-not-allowed opacity-45" : CARD_LINK}`}
          >
            <span className="whitespace-nowrap font-display text-[13px] font-semibold leading-tight tracking-[-0.015em] text-on-primary-fixed sm:text-[17px] xl:text-[18px]">
              {name}
            </span>
            <span className="mt-1 whitespace-nowrap text-caption font-medium text-on-primary-fixed/75 sm:text-label-sm">
              {n} question{n === 1 ? "" : "s"}
            </span>
            {n > 0 && <Segments questions={questions} className="mt-auto max-w-[34%] text-(--accent) max-xl:hidden" />}
            <span className="pointer-events-none absolute -bottom-2 -right-1 -z-10 w-[88px] sm:w-[128px] xl:w-[160px]">
              {TOPICS[name].scene}
            </span>
          </button>
        );
      })}
    </div>
  );
}
