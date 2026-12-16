"use client";
import { useEffect, useRef, useState } from "react";

/**
 * A page title that stays under the top bar while the page scrolls, for a
 * page long enough to lose its place in. The line below it scrolls away; a
 * hairline appears once something is passing underneath.
 *
 * The bar is as wide as the Page's padding, so nothing shows at its sides.
 * Anything on the page that sticks or is jumped to clears it with
 * --pinned-title (app/globals.css), the height of the top bar and this.
 */
export function PinnedTitle({ title, description }: { title: string; description?: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const el = mark.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // The mark sits where the title starts: once it is behind the top bar
    // (56px, 48px on a phone), the title has stopped moving.
    const seen = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), {
      rootMargin: "-56px 0px 0px 0px",
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <>
      <span ref={mark} aria-hidden className="-mb-section h-px" />
      <div
        className={`sticky top-12 z-20 -mx-gutter -mt-sm border-b bg-surface px-gutter py-sm transition-[border-color] duration-150 md:top-14 lg:-mx-xl lg:px-xl ${
          stuck ? "border-line" : "border-transparent"
        }`}
      >
        <h1 className="font-display text-headline-xl text-on-surface">{title}</h1>
      </div>
      {description && (
        <p className="mt-[calc(-1*var(--spacing-section)-4px)] max-w-[46rem] text-body-sm text-on-surface-variant sm:text-body-md">
          {description}
        </p>
      )}
    </>
  );
}
