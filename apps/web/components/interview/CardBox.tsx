"use client";
import { useEffect, useRef } from "react";
import { FOCUS_RING } from "@/lib/focus";

// Index cards behind dividers: each topic's divider has its own paper.
const PAPERS = ["#f8cfa0", "#f5bfa3", "#f1d3b4", "#eec9b9", "#f3dba9"];
const GROUND = "#fdeedd";

export interface BoxTopic {
  name: string;
  count: number;
}

/**
 * Interview questions as a box of index cards: the topics are its dividers,
 * the one picked standing taller and opening onto its cards.
 */
export function CardBox({
  topics,
  active,
  onPick,
  label,
  children,
}: {
  topics: BoxTopic[];
  active: string | null;
  onPick: (topic: string) => void;
  label: string;
  children: React.ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // A narrow strip scrolls sideways: the open divider stays in view when the
  // questions move on to another topic.
  useEffect(() => {
    const row = strip.current;
    const tab = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !tab) return;
    const left = tab.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + tab.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = left - 24;
  }, [active]);

  return (
    <div className="flex min-w-0 flex-col">
      <div
        ref={strip}
        role="tablist"
        aria-label={label}
        className="flex items-end gap-1 overflow-x-auto overflow-y-hidden px-1 pt-1 [scrollbar-width:none] sm:gap-1.5"
      >
        {topics.map(({ name, count }, i) => {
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
              style={{ background: on ? GROUND : PAPERS[i % PAPERS.length] }}
              className={`flex min-w-fit flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-t-xl px-sm text-label-sm font-semibold transition-[height,background-color] duration-200 disabled:opacity-45 sm:flex-none sm:px-md sm:text-label-md ${FOCUS_RING} -outline-offset-2! ${
                on ? "h-12 text-on-surface" : "h-10 text-[#5b3413] enabled:hover:h-11"
              }`}
            >
              {name}
              <span className="tabular font-normal opacity-80">{count}</span>
            </button>
          );
        })}
      </div>
      <div style={{ background: GROUND }} className="rounded-2xl p-3 sm:p-lg">
        {children}
      </div>
    </div>
  );
}
