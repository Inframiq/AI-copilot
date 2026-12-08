"use client";
import { useEffect, useState } from "react";
import { Info } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";
import { isKept, keepPair, keptPairs, overlaps, type SkillOverlap } from "@/lib/skill-overlap";

/**
 * Notes under a skills editor for a skill another one already says
 * ("Critical Thinking" beside "Critical Thinking and Problem-Solving"):
 * remove it, or keep both. Nothing changes without a click.
 */
export function SkillOverlapNotes({
  skills,
  onRemove,
}: {
  skills: readonly string[];
  onRemove: (skill: string) => void;
}) {
  const [kept, setKept] = useState<Set<string>>(() => new Set());
  // Read after mount: the server render has no storage.
  useEffect(() => setKept(keptPairs()), []);

  const shown = overlaps(skills).filter((o) => !isKept(o, kept));
  if (shown.length === 0) return null;

  const keep = (o: SkillOverlap) => {
    keepPair(o);
    setKept(keptPairs());
  };

  return (
    <ul className="flex flex-col gap-xs" aria-label="Skills that may repeat">
      {shown.map((o) => (
        <li
          key={`${o.part}|${o.whole}`}
          className="flex flex-wrap items-center gap-x-sm gap-y-xs rounded-xl border border-outline-variant/30 bg-surface-container-low px-sm py-xs"
        >
          <Info size={16} className="shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 text-caption text-on-surface">
            <span className="font-semibold">{o.part}</span> is already part of{" "}
            <span className="font-semibold">{o.whole}</span>.
          </p>
          <div className="flex shrink-0 items-center sm:gap-xs">
            <button
              type="button"
              onClick={() => onRemove(o.part)}
              aria-label={`Remove ${o.part}`}
              className={`rounded-lg px-xs sm:px-sm py-0.5 text-label-sm text-primary hover:bg-primary/10 ${FOCUS_RING}`}
            >
              {/* Just "Remove" on a phone: the note keeps its width. */}
              Remove<span className="hidden sm:inline"> {o.part}</span>
            </button>
            <button
              type="button"
              onClick={() => keep(o)}
              className={`rounded-lg px-xs sm:px-sm py-0.5 text-label-sm text-on-surface-variant hover:bg-surface-container ${FOCUS_RING}`}
            >
              Keep both
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
