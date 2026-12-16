"use client";

import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { useEffect } from "react";
import { BetaBadge } from "@/components/ui/BetaBadge";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center p-gutter bg-background">
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant shadow-lg p-xl text-center max-w-[28rem] w-full">
        <BetaBadge className="mb-md" />
        <p className="text-headline-md text-on-surface font-bold mb-sm">Something went wrong</p>
        <p className="text-body-md text-on-surface-variant mb-lg">
          An unexpected error occurred. You can try again, or head back to your dashboard.
        </p>
        <div className="flex items-center justify-center gap-md">
          <button
            onClick={reset}
            className={`${BTN_PRIMARY} ${BTN_MD}`}
          >
            Try again
          </button>
          <a
            href="/dashboard"
            className={`${BTN_SECONDARY} ${BTN_MD}`}
          >
            Go to dashboard
          </a>
        </div>
      </div>
    </div>
  );
}
