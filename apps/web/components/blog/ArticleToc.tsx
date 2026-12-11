"use client";
import { useEffect, useState } from "react";
import { MONO } from "@/components/marketing/cta";

export interface TocSection {
  id: string;
  label: string;
}

/**
 * The article's sections, beside the text on wide screens. The section being
 * read is marked as the reader scrolls; each entry jumps to its section.
 */
export function ArticleToc({ sections }: { sections: readonly TocSection[] }) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const headings = sections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => !!el);
    if (!headings.length) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // The last heading above the upper third of the window is the one being read.
      const line = window.innerHeight * 0.3;
      let current = headings[0].id;
      for (const h of headings) if (h.getBoundingClientRect().top <= line) current = h.id;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sections]);

  return (
    <nav aria-label="In this article">
      <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>In this article</p>
      <ol className="mt-md flex flex-col border-l border-[var(--line)]">
        {sections.map((s) => {
          const on = s.id === active;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={on ? "true" : undefined}
                className={`-ml-px block border-l-2 py-[7px] pl-md text-[14px] leading-snug transition-colors focus-visible:outline-none focus-visible:text-[var(--blue)] ${
                  on
                    ? "border-[var(--blue)] font-medium text-[var(--ink)]"
                    : "border-transparent text-[var(--slate)] hover:text-[var(--ink)]"
                }`}
              >
                {s.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
