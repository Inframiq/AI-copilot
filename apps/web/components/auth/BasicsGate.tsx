"use client";
import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useBasics } from "@/lib/basics";

/** No page opens until the sign-up details are in (the user, 2026-12-14):
 * any address, My Profile included, leads to the form that asks for them.
 * The sign-in redirect alone let one click on the sidebar skip it.
 *
 * Account stays open: deleting the account is there, and nobody should have
 * to give their details to leave. */
export function BasicsGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const open = pathname.startsWith("/onboarding") || pathname === "/account";
  const router = useRouter();
  const held = useBasics() === "missing" && !open;
  useEffect(() => {
    if (held) router.replace("/onboarding");
  }, [held, router]);
  return held ? null : children;
}
