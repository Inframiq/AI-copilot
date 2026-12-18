"use client";
import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChatCircleDots, DotsThreeOutline, X } from "@phosphor-icons/react";
import { CreditMeter } from "./CreditMeter";
import { AvatarMenu } from "./AvatarMenu";
import { GlobalSearch, MobileSearch } from "./GlobalSearch";
import { FeedbackWidget, openFeedback } from "../feedback/FeedbackWidget";
import { HelpButton } from "@/components/support/HelpButton";
import { UpgradeButton } from "@/components/plans/UpgradeButton";
import { APP_NAV, PHONE_TABS, isActive } from "@/lib/nav";
import { useBasics } from "@/lib/basics";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { AppOwnership } from "@/components/legal/AppOwnership";

const TABS = PHONE_TABS.map((href) => APP_NAV.find((n) => n.href === href)!);
const MORE = APP_NAV.filter((n) => !PHONE_TABS.includes(n.href));

export function TopNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  // Nowhere to go until the sign-up details are in (BasicsGate).
  const locked = useBasics() === "missing";
  const moreActive = MORE.some((n) => isActive(pathname, n.href));

  // Navigating away closes the sheet; so does Escape.
  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  return (
    <>
      {/* Mobile Top Header */}
      {/* Four things on the right: search, Help, credits, the account.
          Feedback is in the More sheet (mobile redesign, the user,
          2026-12-18: the bar was too crowded). */}
      <header className="md:hidden shrink-0 flex justify-between items-center gap-xs w-full px-2.5 min-[380px]:px-4 h-14

 bg-surface/90 backdrop-blur-md sticky top-0 z-40 border-b border-line">
        <Link href="/dashboard" className="shrink-0 flex items-center gap-xs max-[359px]:[zoom:0.9]">
          <WordmarkLockup width={100} height={22} priority />
        </Link>
        <div className="flex items-center gap-0.5 min-[380px]:gap-1.5">
          <MobileSearch />
          <HelpButton />
          <CreditMeter variant="compact" />
          <AvatarMenu variant="header" />
        </div>
      </header>

      {/* Desktop Top Bar — search + actions. No credit balance: the sidebar
          beside it shows that at every one of these widths. */}
      <header className="hidden md:flex justify-between items-center w-full pl-lg pr-gutter lg:pr-xl h-14 bg-surface/90 backdrop-blur-md sticky top-0 z-30 border-b border-line shrink-0">
        <GlobalSearch />
        {/* With the sidebar open, 1024px leaves this bar about 744px: the
            search box gives way first, and Help uses its short word until
            1280px. */}
        <div className="shrink-0 flex items-center gap-xs ml-sm lg:ml-md">
          <BetaBadge className="mr-xs" />
          <HelpButton />
          <FeedbackWidget variant="pill" />
          <UpgradeButton />
        </div>
      </header>

      {/* Mobile Bottom Tab Bar — four pages and "More" for the rest, so every
          page the laptop sidebar offers is reachable on a phone. Padded for
          the iPhone home indicator. */}
      <nav
        aria-label="Main"
        inert={locked}
        // A bar that floats over the page, clear of the screen's edges, with
        // the page it is on held in a soft pill of its own colour (mobile
        // redesign, the user, 2026-12-18).
        className={`md:hidden fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 grid h-[62px] grid-cols-5 gap-0.5 rounded-[22px] border border-line/80 bg-surface-container-lowest/90 p-1.5 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.28),0_2px_8px_rgba(15,23,42,0.06)] backdrop-blur-xl ${locked ? "*:opacity-40" : ""}`}
      >
        {TABS.map(({ href, icon: Icon, label, short, color }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              style={{ "--nav-accent": color, color: active ? color : undefined, backgroundColor: active ? `color-mix(in srgb, ${color} 11%, transparent)` : undefined } as CSSProperties}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors ${
                active ? "" : "text-on-surface-variant active:bg-surface-container"
              }`}
            >
              <Icon size={22} weight={active ? "fill" : "regular"} />
              <span className="text-[10px] font-semibold leading-tight">{href === "/dashboard" ? label : short ?? label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-controls="more-sheet"
          className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors ${
            moreActive || moreOpen ? "bg-primary-fixed text-primary" : "text-on-surface-variant active:bg-surface-container"
          }`}
        >

          <DotsThreeOutline size={22} weight={moreActive || moreOpen ? "fill" : "regular"} />
          <span className="text-[10px] font-semibold leading-tight">More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50" id="more-sheet">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-on-surface/40 animate-[page-fade_0.15s_ease_both]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More pages"
            className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-line bg-surface-container-lowest px-md pt-sm pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl animate-[card-enter_0.25s_cubic-bezier(0.22,1,0.36,1)_both]"
          >
            <div className="mx-auto mb-sm h-1 w-10 rounded-full bg-outline-variant/60" aria-hidden />
            <div className="mb-sm flex items-center justify-between">
              <p className="text-label-md font-semibold text-on-surface">More</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close"
                className="rounded-full p-1.5 text-on-surface-variant active:bg-surface-container"
              >
                <X size={18} />
              </button>
            </div>
            <ul className="grid grid-cols-4 gap-sm">
              {MORE.map(({ href, icon: Icon, label, short, color }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={() => setMoreOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex flex-col items-center gap-sm rounded-2xl px-1 py-3 text-center text-on-surface transition-colors ${
                        active ? "bg-sidebar ring-1 ring-line" : "active:bg-surface-container"
                      }`}
                    >
                      <span
                        style={{ "--nav-accent": "#fff", backgroundColor: color } as CSSProperties}
                        className="grid h-12 w-12 place-items-center rounded-2xl text-white shadow-sm"
                      >
                        <Icon size={26} weight="fill" />
                      </span>
                      <span className="text-[11px] font-semibold leading-tight">{short ?? label}</span>
                    </Link>
                  </li>
                );
              })}
              {/* Labelled here because the phone top bar only has room for
                  its icon. */}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    openFeedback();
                  }}
                  className="w-full flex flex-col items-center gap-sm rounded-2xl px-1 py-3 text-center transition-colors text-on-surface active:bg-surface-container"
                >
                  <span className="grid h-12 w-12 place-items-center rounded-2xl border border-line bg-surface-container-lowest text-on-surface-variant">
                    <ChatCircleDots size={24} />
                  </span>
                  <span className="text-[11px] font-semibold leading-tight">Feedback</span>
                </button>
              </li>
            </ul>
            <AppOwnership variant="sheet" className="mt-md border-t border-line pt-sm" />
          </div>
        </div>
      )}
    </>
  );
}
