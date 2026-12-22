import type { ComponentType } from "react";
import { CreditCard, IdentificationCard } from "@phosphor-icons/react";
import {
  AnalyticsIcon,
  AtsIcon,
  DashboardIcon,
  ImproveIcon,
  InterviewIcon,
  JdIcon,
  LetterIcon,
  ResumeIcon,
  type NavIconProps,
} from "@/components/ui/nav-icons";

export interface NavItem {
  href: string;
  icon: ComponentType<NavIconProps>;
  label: string;
  /** The phone tab bar's shorter name, where the full one won't fit. */
  short?: string;
}

/** A tool also has its own colour, the one its page and its Dashboard card
 * are drawn in. White reads on every one of them. */
export interface ToolItem extends NavItem {
  color: string;
}

// The tools the app's navigation offers — the laptop sidebar lists them all,
// the phone shows four as tabs and the rest under "More". One list, so a page
// added for one is never missing from the other.
//
// My Profile and Account are not tools: listed beside Resume Builder, Profile
// read as a second way to make a résumé. They sit behind the avatar instead
// (ACCOUNT_NAV, components/layout/AvatarMenu.tsx).
//
// Career Path was removed on 2026-10-14 and Networking on 2026-10-15; both
// may return as separate releases.
export const APP_NAV: ToolItem[] = [
  { href: "/dashboard", icon: DashboardIcon, label: "Dashboard", color: "#0b1f5c" },
  { href: "/jd", icon: JdIcon, label: "JD Analyzer", short: "JD", color: "#2952ff" },
  { href: "/studio", icon: ResumeIcon, label: "Resume Builder", short: "Resume", color: "#6a4df5" },
  { href: "/ats-check", icon: AtsIcon, label: "ATS Checker", color: "#0b7fca" },
  { href: "/improve", icon: ImproveIcon, label: "Improve Resume", color: "#0b7d77" },
  { href: "/cover-letters", icon: LetterIcon, label: "Cover Letter", color: "#d13b78" },
  { href: "/interview", icon: InterviewIcon, label: "Interview Center", short: "Interview", color: "#d4661a" },
  { href: "/analytics", icon: AnalyticsIcon, label: "Analytics", color: "#1b8a4c" },
];

/** The avatar menu's pages, above its Sign out. Search finds these too. */
export const ACCOUNT_NAV: NavItem[] = [
  { href: "/profile", icon: IdentificationCard, label: "My Profile" },
  { href: "/account", icon: CreditCard, label: "Account" },
];

/** The phone's tab bar, in thumb order; everything else sits under "More". */
export const PHONE_TABS = ["/dashboard", "/jd", "/studio", "/interview"];

export function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(href + "/");
}
