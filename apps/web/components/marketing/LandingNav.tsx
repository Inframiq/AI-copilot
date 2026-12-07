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
  { href: "/#transformation", label: "How it works" },
  { href: "/#features", label: "Features" },
  { href: "/#trust", label: "Accuracy" },
  { href: "/pricing", label: "Pricing" },
] as const;

/** An underline that draws in from the left on hover and focus. */
const UNDERLINE_BASE =
  "relative py-1 transition-colors focus-visible:outline-none " +
  "after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 " +
  "after:transition-transform after:duration-300 after:ease-[cubic-bezier(0.22,1,0.36,1)] hover:after:scale-x-100 focus-visible:after:scale-x-100";
const underline = (onDark: boolean) =>
  `${UNDERLINE_BASE} ${
    onDark
      ? "hover:text-white focus-visible:text-white after:bg-white"
      : "hover:text-[var(--ink)] focus-visible:text-[var(--ink)] after:bg-[var(--ink)]"
  }`;

/**
 * The bar along the top: plain until the page scrolls, then a hairline and a
 * frosted white. `dark`: the page opens on a dark section (the landing's
 * hero), so until it scrolls the bar is light-on-dark.
 */
export function LandingNav({ dark = false }: { dark?: boolean }) {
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

  const onDark = dark && !scrolled && !open;
  const UNDERLINE = underline(onDark);

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,border-color] duration-300 ${
        scrolled || open
          ? "border-b border-[var(--line)] bg-white/[0.97] backdrop-blur-md"
          : "border-b border-transparent bg-transparent"
      }`}
    >
      <nav aria-label="Main" className="mx-auto flex h-[68px] max-w-[1240px] items-center justify-between gap-md px-gutter">
        <Link
          href="/"
          aria-label="KripaX home"
          className="flex shrink-0 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
        >
          <WordmarkLockup width={124} height={27} priority onDark={onDark} />
        </Link>

        <div className={`hidden items-center gap-xl text-[14px] font-medium lg:flex ${onDark ? "text-[#b9bec8]" : "text-[var(--slate)]"}`}>
          {LINKS.map((l) =>
            l.href.includes("#") ? (
              <a key={l.href} href={l.href} className={UNDERLINE}>{l.label}</a>
            ) : (
              <Link
                key={l.href}
                href={l.href}
                aria-current={pathname === l.href ? "page" : undefined}
                className={`${UNDERLINE} ${pathname === l.href ? `${onDark ? "text-white" : "text-[var(--ink)]"} after:scale-x-100` : ""}`}
              >
                {l.label}
              </Link>
            ),
          )}
        </div>

        <div className="flex shrink-0 items-center gap-sm">
          <Link href="/login" className={`hidden text-[14px] font-medium sm:inline-block ${onDark ? "text-[#b9bec8]" : "text-[var(--slate)]"} ${UNDERLINE}`}>
            Sign in
          </Link>
          <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE_SM}`}>
            Get started free
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
            className={`flex h-10 w-10 items-center justify-center rounded-full ring-1 ring-inset focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] lg:hidden ${
              onDark ? "text-white ring-white/25" : "text-[var(--ink)] ring-[var(--line)]"
            }`}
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
            className="absolute inset-x-0 top-full border-y border-[var(--line)] bg-white px-gutter pb-lg pt-sm shadow-[0_24px_40px_-24px_rgba(10,12,16,0.25)] lg:hidden"
          >
            <ul className="flex flex-col">
              {[...LINKS, { href: "/login", label: "Sign in" }].map((l) => (
                <li key={l.href}>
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
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
