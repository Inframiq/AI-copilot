"use client";
import { useLayoutEffect, useRef } from "react";
import { FIELD } from "@/components/ui/controls";
import type { Run } from "@/lib/mark-posting";

/** The posting's words with a highlighter drawn through the skills. The marks
 *  sweep in one after another, in reading order. */
export function Marked({ runs }: { runs: Run[] }) {
  let n = 0;
  return runs.map((run, i) =>
    run.mark ? (
      <mark
        key={i}
        className={`jd-mark ${run.mark === "matched" ? "jd-mark-have" : "jd-mark-need"}`}
        style={{ animationDelay: `${Math.min(n++ * 70, 1400)}ms` }}
      >
        {run.text}
      </mark>
    ) : (
      run.text
    ),
  );
}

// Both layers must wrap alike: same type, padding, border and gutter.
const TEXT =
  "p-3 text-body-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:break-word] [scrollbar-gutter:stable]";

/**
 * The job posting's text box. A text box can't hold marks of its own, so a
 * copy of the text lies behind it, unseen but for its highlights, and
 * scrolls with it: the posting stays editable where it was pasted.
 */
export function PostingField({
  id,
  value,
  onChange,
  runs,
  readOnly = false,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** The marked posting, once it has been analyzed. */
  runs: Run[] | null;
  /** While it is being read: a change then would drop the result. */
  readOnly?: boolean;
  placeholder: string;
}) {
  const behind = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Phones set a text box larger than its class says (globals.css), so the
  // copy takes its type from the box itself; and the marks arrive with the
  // box already scrolled to wherever it was.
  useLayoutEffect(() => {
    if (!runs) return;
    const match = () => {
      if (!behind.current || !box.current) return;
      const { fontSize, lineHeight, letterSpacing } = getComputedStyle(box.current);
      Object.assign(behind.current.style, { fontSize, lineHeight, letterSpacing });
      behind.current.scrollTop = box.current.scrollTop;
    };
    match();
    window.addEventListener("resize", match);
    return () => window.removeEventListener("resize", match);
  }, [runs]);
  return (
    <>
      {runs && (
        <div
          ref={behind}
          aria-hidden
          className={`absolute inset-0 overflow-hidden border border-transparent text-transparent ${TEXT}`}
        >
          <Marked runs={runs} />
          {"\n "}
        </div>
      )}
      <textarea
        ref={box}
        id={id}
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (behind.current) behind.current.scrollTop = e.currentTarget.scrollTop;
        }}
        className={`${FIELD} relative block min-h-[220px] w-full flex-1 resize-y bg-transparent! sm:min-h-[320px] ${TEXT}`}
        placeholder={placeholder}
      />
    </>
  );
}
