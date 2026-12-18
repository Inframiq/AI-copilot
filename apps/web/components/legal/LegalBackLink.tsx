"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";
import { createBrowserClient } from "@/lib/supabase";

/**
 * The way back from a legal page. Signed in (Account links here), the way
 * back is the dashboard, and "Back to home" read as leaving the app. Until
 * the session check answers it links home, which the middleware sends a
 * signed-in visitor on to the dashboard anyway.
 */
export function LegalBackLink() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    createBrowserClient()
      .auth.getSession()
      .then((res: { data: { session: unknown } }) => {
        if (!cancelled) setSignedIn(!!res.data.session);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Link
      href={signedIn ? "/dashboard" : "/"}
      aria-label={signedIn ? "Back to dashboard" : "Back to home"}
      className={`inline-flex min-h-[40px] shrink-0 items-center gap-xs rounded-lg text-[14px] font-medium text-[var(--slate)] transition-colors hover:text-[var(--ink)] ${FOCUS_RING}`}
    >
      <ArrowLeft size={16} />
      {/* The narrowest phones: "Back", beside the full logo. */}
      Back
      <span className="-ml-xs max-[379px]:hidden">&nbsp;{signedIn ? "to dashboard" : "to home"}</span>

    </Link>
  );
}
