"use client";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowUUpLeft, ChartBar, ClockCounterClockwise, Lifebuoy, SignOut, SquaresFour, Star, Tag, Trash, UsersThree,
  type Icon,
} from "@phosphor-icons/react";
import { ByCompany } from "@/components/ui/ByCompany";
import { BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";

export type Tab = "overview" | "users" | "support" | "charged-twice" | "deletion" | "feedback" | "analytics" | "coupons" | "logs";

/** In groups: people and what they are waiting for, the business, the record. */
const GROUPS: { id: Tab; label: string; icon: Icon; color: string }[][] = [
  [{ id: "overview", label: "Overview", icon: SquaresFour, color: "#0b1f5c" }],
  [
    { id: "users", label: "Users", icon: UsersThree, color: "#2952ff" },
    { id: "support", label: "Support", icon: Lifebuoy, color: "#0b7fca" },
    { id: "charged-twice", label: "Refunds due", icon: ArrowUUpLeft, color: "#c62f1e" },
    { id: "deletion", label: "Deletion requests", icon: Trash, color: "#5b6275" },
    { id: "feedback", label: "Feedback", icon: Star, color: "#d4661a" },
  ],
  [
    { id: "analytics", label: "Analytics", icon: ChartBar, color: "#1b8a4c" },
    { id: "coupons", label: "Coupons", icon: Tag, color: "#d13b78" },
  ],
  [{ id: "logs", label: "Logs", icon: ClockCounterClockwise, color: "#6a4df5" }],
];
export const TAB_IDS = GROUPS.flat().map((t) => t.id);

/**
 * Admin's frame: the app's own sidebar look from lg up; below it, the logo
 * and a row of sections that swipes. One list of buttons, laid out twice.
 */
export function AdminShell({ tab, onTab, waiting, onSignOut, children }: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** How many in each section wait for an admin. */
  waiting: Partial<Record<Tab, number>>;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const nav = useRef<HTMLElement>(null);
  // On a phone the open section can be off the end of the row.
  useEffect(() => {
    nav.current?.querySelector("[aria-current]")?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [tab]);
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-30 flex flex-col border-line bg-sidebar max-lg:border-b lg:h-screen lg:border-r lg:px-3 lg:pb-md">
        <div className="flex items-center justify-between gap-sm px-gutter pt-3 lg:px-1.5 lg:pt-[15px]">
          <span className="flex items-start gap-sm">
            <span className="flex flex-col">
              <Image src="/brand/logo-wordmark.png" alt="KripaX" width={136} height={30} priority className="h-[30px] w-[136px] max-w-none [clip-path:inset(0_11%_0_0)]" />
              <ByCompany className="mt-1.5 text-[10px]" />
            </span>
            <span className="-ml-3 mt-1 rounded-md bg-[#0b1f5c] px-1.5 py-0.5 text-caption font-semibold text-white">Admin</span>
          </span>
          <button onClick={onSignOut} className={`${BTN_SECONDARY} ${BTN_SM} lg:absolute lg:inset-x-3 lg:bottom-md`}>
            <SignOut size={16} weight="bold" />
            Sign out
          </button>
        </div>
        <nav
          ref={nav}
          aria-label="Admin"
          className="flex gap-0.5 overflow-x-auto px-gutter py-sm scrollbar-none lg:mb-12 lg:mt-md lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:px-px"
        >
          {GROUPS.map((group, g) => (
            <div key={group[0].id} className={`flex shrink-0 gap-0.5 lg:flex-col ${g > 0 ? "lg:mt-sm lg:border-t lg:border-line lg:pt-sm" : ""}`}>
              {group.map(({ id, label, icon: Icon, color }) => {
                const open = tab === id;
                const count = waiting[id] ?? 0;
                return (
                  <button
                    key={id}
                    onClick={() => onTab(id)}
                    aria-current={open ? "page" : undefined}
                    className={`flex h-10 shrink-0 items-center gap-sm whitespace-nowrap rounded-xl border px-3 text-label-md transition-colors lg:h-11 lg:gap-2.5 lg:px-1.5 lg:text-[15px] ${FOCUS_RING} ${
                      open
                        ? "border-line bg-surface-container-lowest font-semibold text-on-surface shadow-sm"
                        : "border-transparent font-medium text-on-surface-variant hover:bg-on-primary-fixed/5 hover:text-on-surface"
                    }`}
                  >
                    <span
                      style={{ "--c": color } as CSSProperties}
                      className={`hidden h-8 w-8 shrink-0 place-items-center rounded-[9px] lg:grid ${open ? "bg-[var(--c)] text-white shadow-sm" : "text-[var(--c)]"}`}
                    >
                      <Icon size={20} weight={open ? "fill" : "regular"} />
                    </span>
                    {label}
                    {count > 0 && (
                      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-error px-1.5 text-caption font-semibold tabular text-on-error lg:ml-auto lg:mr-1">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <main className="mx-auto flex w-full min-w-0 max-w-[1240px] flex-col gap-lg px-gutter pb-xxl pt-lg lg:px-xl lg:pt-xl">{children}</main>
    </div>
  );
}
