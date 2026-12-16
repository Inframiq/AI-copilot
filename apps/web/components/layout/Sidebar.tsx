"use client";
import { useEffect, useSyncExternalStore, type CSSProperties } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { CaretDoubleLeft } from "@phosphor-icons/react";
import { CreditMeter } from "./CreditMeter";
import { AvatarMenu } from "./AvatarMenu";
import { ByCompany } from "@/components/ui/ByCompany";
import { AppOwnership } from "@/components/legal/AppOwnership";
import { useSidebarStore } from "@/stores/sidebar-store";
import { APP_NAV, isActive } from "@/lib/nav";
import { useBasics } from "@/lib/basics";
import { FOCUS_RING } from "@/lib/focus";

/** The widths where the stylesheet narrows the sidebar to its rail unless the
 * user chose otherwise (--sidebar-w in globals.css). Without reading it here
 * the rail kept the full sidebar's contents, spilling over the page. */
const RAIL_RANGE = "(min-width: 48rem) and (max-width: 79.99rem)";
function watchRail(changed: () => void) {
  const mq = window.matchMedia?.(RAIL_RANGE);
  mq?.addEventListener("change", changed);
  return () => mq?.removeEventListener("change", changed);
}
const inRailRange = () => window.matchMedia?.(RAIL_RANGE).matches ?? false;

/** A row and the gap under it, in px: how far the highlight travels. */
const ROW_STEP = 46;

export function Sidebar() {
  const pathname = usePathname();
  const override = useSidebarStore((s) => s.override);
  const toggle = useSidebarStore((s) => s.toggle);
  const hydrate = useSidebarStore((s) => s.hydrate);

  // The inline script in app/layout.tsx already applied the stored choice to
  // the DOM before first paint; this only syncs React's copy of it.
  useEffect(() => hydrate(), [hydrate]);

  const rail = useSyncExternalStore(watchRail, inRailRange, () => false);
  const collapsed = override === null ? rail : override === "collapsed";
  // Nowhere to go until the sign-up details are in (BasicsGate).
  const locked = useBasics() === "missing";
  const at = APP_NAV.findIndex((n) => isActive(pathname, n.href));

  // The override lives on <html>, not on this element: --sidebar-w has to
  // resolve for <main> too (see (app)/layout.tsx), and <main> is a sibling.
  // With no override the attribute is absent and the stylesheet's breakpoint
  // rule applies, so the right rail paints before React hydrates.
  useEffect(() => {
    const root = document.documentElement;
    if (override === null) delete root.dataset.sidebar;
    else root.dataset.sidebar = override;
  }, [override]);

  return (
    <aside
      className={`hidden md:flex flex-col ${collapsed ? "px-sm" : "px-3"} bg-sidebar h-screen w-[var(--sidebar-w)] left-0 fixed border-r border-line z-50 transition-[width,padding] duration-300`}
    >
      {/* Logo: one image at both widths. The rail shows its K and the open
          sidebar uncovers the name beside it, so the mark never moves, swaps
          or waits for a second file. The cut on the right also leaves out the
          empty edge of the file, which has a faint line in it. */}
      <Link
        href="/dashboard"
        className={`shrink-0 flex flex-col overflow-hidden rounded-lg pt-[15px] transition-[padding] duration-300 ${FOCUS_RING} ${
          collapsed ? "px-[11px] pb-md" : "px-1.5 pb-md"
        }`}
      >
        <Image
          src="/brand/logo-wordmark.png"
          alt="KripaX"
          width={136}
          height={30}
          priority
          className={`h-[30px] w-[136px] max-w-none transition-[clip-path] duration-300 ${
            collapsed ? "[clip-path:inset(0_75.5%_0_0)]" : "[clip-path:inset(0_11%_0_0)]"
          }`}
        />
        <span
          className={`transition-[max-height,opacity,margin] duration-300 ${collapsed ? "max-h-0 opacity-0" : "mt-1.5 max-h-4 opacity-100"}`}
        >
          <ByCompany className="text-[10px]" />
        </span>
      </Link>

      {/* Collapse flap — an edge handle, the conventional place to find one.
          It began as a footer row beneath eight identically-styled nav links
          and was invisible there.

          Level with the top bar's search box: TopNav is h-14 (56px) so the
          box centres 28px down, and the aside starts at the viewport top,
          so top-sm puts this 40px flap's centre on the same line.

          It hangs on the aside rather than inside the nav because the nav
          scrolls, and overflow-y:auto computes overflow-x to auto too, which
          would clip it. The aside is position:fixed (already a containing
          block) and sets no overflow. */}
      <button
        type="button"
        onClick={() => toggle(collapsed)}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className={`absolute top-sm right-0 translate-x-full z-10 flex items-center justify-center w-5 h-10 rounded-r-lg border border-l-0 border-line bg-sidebar text-on-surface-variant hover:text-primary transition-colors duration-200 ${FOCUS_RING}`}
      >
        <CaretDoubleLeft
          size={12}
          weight="bold"
          className={`transition-transform duration-300 ${collapsed ? "rotate-180" : ""}`}
        />
      </button>

      {/* The sections. One highlight sits behind the rows and slides to the
          page you are on; that page's icon is set in its section's colour. */}
      <nav
        aria-label="Main"
        inert={locked}
        className={`flex-1 min-h-0 overflow-y-auto scrollbar-none ${locked ? "opacity-40" : ""}`}
      >
        <div className="relative flex flex-col gap-0.5 p-px">
          <span
            aria-hidden
            style={{ transform: `translateY(${Math.max(at, 0) * ROW_STEP}px)` }}
            className={`absolute inset-x-px top-px h-11 rounded-xl border border-line bg-surface-container-lowest shadow-sm transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              at < 0 ? "opacity-0" : ""
            }`}
          />
          {APP_NAV.map(({ href, icon: Icon, label, color }, i) => {
            const active = i === at;
            return (
              <Link
                key={label}
                href={href}
                data-tour={href}
                // The icon is the only visible affordance on the rail, so the
                // accessible name and the hover tooltip both have to carry the
                // label or the collapsed sidebar is unusable.
                aria-label={label}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={`group relative flex h-11 shrink-0 items-center rounded-xl text-[15px] tracking-[-0.01em] overflow-hidden whitespace-nowrap transition-[padding,gap,background-color,color] duration-300 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                  collapsed ? "gap-0 px-[11px]" : "gap-2.5 px-1.5"
                } ${
                  active
                    ? "font-semibold text-on-surface"
                    : "font-medium text-on-surface-variant hover:bg-on-primary-fixed/5 hover:text-on-surface"
                }`}
              >
                <span
                  style={{ "--nav-accent": active ? "#fff" : color, backgroundColor: active ? color : undefined } as CSSProperties}
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-[9px] transition-[background-color,color] duration-300 ${
                    active ? "text-white shadow-sm" : "text-on-primary-fixed/75"
                  }`}
                >
                  <Icon size={20} weight={active ? "fill" : "regular"} />
                </span>
                {/* Mounted in both states: unmounting made the text vanish
                    instantly while the sidebar took 300ms to narrow. */}
                <span
                  className={`overflow-hidden transition-[max-width,opacity] duration-300 ${
                    collapsed ? "max-w-0 opacity-0" : "max-w-[180px] opacity-100"
                  }`}
                >
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Bottom — the balance, then the account it belongs to, then who owns
          KripaX, set off by a hairline. */}
      <div className="shrink-0 mt-auto pt-sm pb-3 flex flex-col gap-xs">
        <CreditMeter variant={collapsed ? "rail" : "full"} />
        <AvatarMenu variant={collapsed ? "rail" : "sidebar"} />
        <AppOwnership
          variant={collapsed ? "rail" : "sidebar"}
          className={collapsed ? "" : "mt-xs border-t border-line pt-3"}
        />
      </div>
    </aside>
  );
}
