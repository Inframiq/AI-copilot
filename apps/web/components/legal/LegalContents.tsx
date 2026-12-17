"use client";
import { useEffect, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";

export type LegalSection = { id: string; title: string };

const LINK =
  "block py-[6px] text-[14px] leading-[1.45] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

/**
 * A policy's contents: a list that stays beside the text on a laptop, with the
 * section being read marked, and a closed "On this page" above it on a phone.
 */
export function LegalContents({ sections }: { sections: LegalSection[] }) {
  const [reading, setReading] = useState(sections[0]?.id);
  useEffect(() => {
    // The last heading to have passed the top of the window is the one being read.
    const mark = () => {
      const passed = sections.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 140);
      setReading((passed.at(-1) ?? sections[0])?.id);
    };
    mark();
    window.addEventListener("scroll", mark, { passive: true });
    return () => window.removeEventListener("scroll", mark);
  }, [sections]);

  return (
    <div data-contents>
      <nav aria-label="On this page" className="sticky top-[40px] hidden max-h-[calc(100vh-80px)] overflow-y-auto lg:block">
        <p className="mb-sm text-[13px] font-semibold text-[var(--ink)]">On this page</p>
        <ol className="border-l border-[var(--line)]">
          {sections.map(({ id, title }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                aria-current={reading === id ? "location" : undefined}
                className={`${LINK} -ml-px border-l-2 pl-md ${
                  reading === id
                    ? "border-[var(--blue)] font-medium text-[var(--blue)]"
                    : "border-transparent text-[var(--slate)] hover:text-[var(--ink)]"
                }`}
              >
                {title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <details className="group rounded-[8px] bg-[var(--mist)] lg:hidden">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-md text-[15px] font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden">
          On this page
          <CaretDown size={16} className="transition-transform group-open:rotate-180" />
        </summary>
        <ol className="px-md pb-md">
          {sections.map(({ id, title }) => (
            <li key={id}>
              <a href={`#${id}`} className={`${LINK} text-[var(--slate)] hover:text-[var(--ink)]`}>{title}</a>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
