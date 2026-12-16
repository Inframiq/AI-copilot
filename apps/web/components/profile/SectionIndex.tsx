"use client";
import { useEffect, useState } from "react";
import { FOCUS_RING } from "@/lib/focus";

/**
 * The profile's sections, listed beside them on a laptop: the page runs to
 * several screens, and the one being edited is rarely the one in view. Read
 * from the page itself (SectionHeader marks its title), because which
 * sections exist, and their order, depend on the profile.
 */
export function SectionIndex() {
  const [titles, setTitles] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const page = document.querySelector("[data-profile-sections]");
    if (!page) return;
    const headings = () => [...page.querySelectorAll<HTMLElement>("[data-section-title]")];
    const read = () => {
      const all = headings();
      const next = all.map((h) => h.dataset.sectionTitle!);
      setTitles((was) => (was.join("\n") === next.join("\n") ? was : next));
      // The last one whose title has passed the top third of the window.
      const passed = all.filter((h) => h.getBoundingClientRect().top < window.innerHeight / 3);
      setCurrent((passed.at(-1) ?? all[0])?.dataset.sectionTitle ?? null);
    };
    read();
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    // Sections are added and removed as direct children of the column.
    const added = new MutationObserver(later);
    added.observe(page, { childList: true });
    // `capture`: the app scrolls its main column, not the window.
    window.addEventListener("scroll", later, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      added.disconnect();
      window.removeEventListener("scroll", later, { capture: true });
    };
  }, []);

  function go(title: string) {
    const section = document.querySelector(`[data-section-title="${CSS.escape(title)}"]`)?.closest("section");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }

  return (
    <nav aria-label="Profile sections" className="hidden xl:block">
      <ul className="sticky top-[calc(var(--pinned-title)+12px)] flex flex-col gap-0.5">
        {titles.map((title) => (
          <li key={title}>
            <button
              type="button"
              onClick={() => go(title)}
              aria-current={current === title ? "true" : undefined}
              className={`w-full truncate rounded-lg px-3 py-1.5 text-left text-label-sm font-normal transition-colors ${FOCUS_RING} ${
                current === title
                  ? "bg-surface-container font-medium text-on-surface"
                  : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
              }`}
            >
              {title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
