"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { CTA_PRIMARY } from "./cta";

/**
 * Phones only (mobile redesign, the user, 2026-12-18): one way in that stays
 * within reach, instead of a button repeated in every section. It rises once
 * the page's own opening has scrolled away and steps aside where the page
 * already offers the same thing: the closing section and the footer, marked
 * `data-cta-end`.
 */
export function MobileCta() {
  const [past, setPast] = useState(false);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const onScroll = () => setPast(window.scrollY > Math.min(560, window.innerHeight * 0.7));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const ends = document.querySelectorAll("[data-cta-end]");
    const seen = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target));
      setAtEnd(seen.size > 0);
    });
    ends.forEach((el) => io.observe(el));
    return () => {
      window.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, []);

  const shown = past && !atEnd;
  return (
    <div
      aria-hidden={!shown}
      inert={!shown}
      className={`fixed inset-x-0 bottom-0 z-30 px-gutter pb-[max(14px,env(safe-area-inset-bottom))] transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:hidden ${
        shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[130%] opacity-0"
      }`}
    >
      <Link
        href="/register"
        className={`${CTA_PRIMARY} group h-14 w-full text-[16px] shadow-[0_14px_32px_-10px_rgba(41,82,255,0.55),0_2px_6px_rgba(0,0,0,0.08)]`}
      >
        Get started free
        <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
      </Link>
    </div>
  );
}
