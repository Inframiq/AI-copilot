"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useReduced } from "./useReduced";
import { ArrowRight, List, X } from "@phosphor-icons/react";
import { CTA_PRIMARY, CTA_SECONDARY, CTA_SIZE_SM, DISPLAY_FONT } from "./cta";

import { WordmarkLockup } from "@/components/ui/ByCompany";

// "/#..." rather than "#...": the nav also heads Pricing, where a bare hash
// would point at a section that page does not have. On the landing page the
// browser still treats these as same-page jumps.
const LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/features", label: "Features" },
  { href: "/ats-checker", label: "ATS Checker" },
  { href: "/accuracy", label: "Accuracy" },
  { href: "/pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
] as const;

/** An underline that draws in from the left on hover and focus. */
const UNDERLINE =
  "relative py-[7px] leading-none transition-colors hover:text-[var(--ink)] focus-visible:text-[var(--ink)] focus-visible:outline-none " +
  "after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-[var(--ink)] " +
  "after:transition-transform after:duration-300 after:ease-[cubic-bezier(0.22,1,0.36,1)] hover:after:scale-x-100 focus-visible:after:scale-x-100";

/** The bar along the top: plain until the page scrolls, then a hairline and a frosted white. */
export function LandingNav() {
  const reduce = useReduced();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    // The menu covers the screen: the page under it stays put.
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = before;
    };
  }, [open]);

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,border-color] duration-300 ${
        // Open: plain white, no blur. A backdrop filter would make the bar
        // the frame of the fixed menu below and shrink it to the bar.
        open
          ? "border-b border-[var(--line)] bg-white"
          : scrolled
            ? "border-b border-[var(--line)] bg-white/[0.97] backdrop-blur-md"
            : "border-b border-transparent bg-transparent"

      }`}
    >
      <nav aria-label="Main" className="mx-auto flex h-[68px] max-w-[var(--page)] items-center justify-between gap-xs px-gutter min-[380px]:gap-md">
        <Link
          href="/"
          aria-label="KripaX home"
          className="flex shrink-0 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
        >
          <span className="max-[359px]:[zoom:0.9]"><WordmarkLockup width={124} height={27} priority /></span>
        </Link>

        <div className="hidden items-center gap-xl text-[14px] font-medium text-[var(--slate)] lg:flex">
          {LINKS.map((l) =>
            l.href.includes("#") ? (
              <a key={l.href} href={l.href} className={UNDERLINE}>{l.label}</a>
            ) : (
              <Link
                key={l.href}
                href={l.href}
                aria-current={pathname === l.href ? "page" : undefined}
                className={`${UNDERLINE} ${pathname === l.href || pathname.startsWith(`${l.href}/`) ? "text-[var(--ink)] after:scale-x-100" : ""}`}
              >
                {l.label}
              </Link>
            ),
          )}
        </div>

        <div className="flex shrink-0 items-center gap-xs min-[380px]:gap-sm">
          {/* Ink and 24px clear of the button: in the links' grey and 8px away it read as part of the button. */}
          <Link href="/login" className={`mr-md hidden text-[14px] font-medium text-[var(--ink)] sm:inline-block ${UNDERLINE}`}>
            Sign in
          </Link>
          {/* Phones: the bar holds the logo and the menu only, and the menu
              carries this button (mobile redesign, the user, 2026-12-18). */}
          <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE_SM} max-sm:hidden`}>
            {/* One line of text, so the button's gap never falls between the words. */}
            <span>Get started<span> free</span></span>
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] lg:hidden"
          >
            {open ? <X size={18} /> : <List size={18} />}
          </button>
        </div>
      </nav>

      {/* Phones and tablets: the whole screen under the bar, the pages in
          large type and the two ways in at the bottom (mobile redesign, the
          user, 2026-12-18). Laid over the page, not in its flow. */}
      <AnimatePresence>
        {open && (
          <motion.div
            id="landing-menu"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 bottom-0 top-[68px] flex flex-col overflow-y-auto bg-white px-gutter pb-[max(20px,env(safe-area-inset-bottom))] lg:hidden"
          >
            <ul className="flex flex-col pt-md">
              {LINKS.map((l, i) => {
                const here = pathname === l.href || pathname.startsWith(`${l.href}/`);
                return (
                  <motion.li
                    key={l.href}
                    initial={reduce ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 + i * 0.035, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <a
                      href={l.href}
                      onClick={() => setOpen(false)}
                      aria-current={here ? "page" : undefined}
                      className={`${DISPLAY_FONT} group flex min-h-[58px] items-center justify-between gap-md text-[30px] font-semibold tracking-[-0.035em] focus-visible:outline-none focus-visible:text-[var(--blue)] ${
                        here ? "text-[var(--blue)]" : "text-[var(--ink)]"
                      }`}
                    >
                      {l.label}
                      <ArrowRight size={20} weight="bold" aria-hidden className="text-[var(--slate-2)] transition-transform group-active:translate-x-0.5" />
                    </a>
                  </motion.li>
                );
              })}
            </ul>
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="mt-auto flex flex-col gap-sm pt-xl"
            >
              <Link href="/register" onClick={() => setOpen(false)} className={`${CTA_PRIMARY} h-14 w-full text-[16px]`}>
                Get started free
              </Link>
              <Link href="/login" onClick={() => setOpen(false)} className={`${CTA_SECONDARY} h-14 w-full text-[16px]`}>
                Sign in
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
