"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useReduced } from "./useReduced";
import { List, X } from "@phosphor-icons/react";
import { CTA_PRIMARY, CTA_SIZE_SM } from "./cta";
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
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,border-color] duration-300 ${
        scrolled || open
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

      {/* Laid over the page, not in its flow: a panel that pushed the page
          down would shift every section link's target by its own height. */}
      <AnimatePresence>
        {open && (
          <motion.div
            id="landing-menu"
            initial={reduce ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-0 top-full max-h-[calc(100dvh-68px)] overflow-y-auto border-y border-[var(--line)] bg-white px-gutter pb-lg pt-sm shadow-[0_24px_40px_-24px_rgba(0,0,0,0.25)] lg:hidden"
          >
            <ul className="grid sm:grid-cols-2 sm:gap-x-xl">
              {[...LINKS, { href: "/login", label: "Sign in" }].map((l) => (
                <li key={l.href} className={l.href === "/login" ? "sm:hidden" : undefined}>
                  <a
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className="flex h-12 items-center border-b border-[var(--line)] text-[17px] font-medium text-[var(--ink)] focus-visible:outline-none focus-visible:text-[var(--blue)]"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
            <Link
              href="/register"
              onClick={() => setOpen(false)}
              className={`${CTA_PRIMARY} mt-lg h-12 w-full sm:hidden`}
            >
              Get started free
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
