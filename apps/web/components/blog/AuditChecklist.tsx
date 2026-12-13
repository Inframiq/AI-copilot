"use client";
import { useEffect, useState } from "react";
import { FIGURE } from "@/components/marketing/cta";

/**
 * A checklist the reader ticks against their own resume. Ticks are kept in
 * this browser only (localStorage), so coming back to the page keeps them.
 */
export function AuditChecklist({ items, storageKey }: { items: readonly string[]; storageKey: string }) {
  const [checked, setChecked] = useState<boolean[]>(() => items.map(() => false));

  // Read after mount: the server renders every box empty, so reading during
  // the first render would give the browser different HTML from the server's.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved)) setChecked(items.map((_, i) => saved[i] === true));
    } catch {
      /* a damaged entry starts the list empty */
    }
  }, [items, storageKey]);

  const save = (next: boolean[]) => {
    setChecked(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* private mode: the ticks last for this visit only */
    }
  };

  const done = checked.filter(Boolean).length;

  return (
    <div className="my-lg rounded-[12px] border border-[var(--line)]">
      <div className="flex items-center justify-between gap-md border-b border-[var(--line)] px-md py-sm sm:px-lg">
        <p className="text-[14px] text-[var(--slate)]" aria-live="polite">
          <span className={`${FIGURE} font-semibold text-[var(--ink)]`}>
            {done} of {items.length}
          </span>{" "}
          {done === items.length ? "checks passed. Ready to send." : "checks passed"}
        </p>
        {done > 0 && (
          <button
            type="button"
            onClick={() => save(items.map(() => false))}
            className="text-[13px] font-medium text-[var(--slate)] underline-offset-2 hover:text-[var(--ink)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
          >
            Clear
          </button>
        )}
      </div>
      <div aria-hidden className="h-[3px] bg-[var(--mist)]">
        <div
          className="h-full bg-[var(--blue)] transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${(done / items.length) * 100}%` }}
        />
      </div>
      <ul className="flex flex-col p-xs sm:p-sm">
        {items.map((item, i) => (
          <li key={item}>
            <label className="flex cursor-pointer items-start gap-md rounded-[8px] px-sm py-sm hover:bg-[var(--mist)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--blue)]">
              <input
                type="checkbox"
                checked={checked[i]}
                onChange={(e) => save(checked.map((c, j) => (j === i ? e.target.checked : c)))}
                className="mt-[3px] h-[18px] w-[18px] shrink-0 cursor-pointer accent-[var(--blue)] focus-visible:outline-none"
              />
              <span
                className={`text-[15px] leading-[1.55] transition-colors ${checked[i] ? "text-[var(--slate-2)]" : "text-[var(--ink-2)]"}`}
              >
                {item}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
