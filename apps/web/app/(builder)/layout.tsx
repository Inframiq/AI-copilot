import { PlanTracker } from "@/components/analytics/PlanTracker";
import { PolicyUpdatePrompt } from "@/components/legal/PolicyUpdatePrompt";
import { ViewportLock } from "@/components/layout/ViewportLock";
import { BasicsGate } from "@/components/auth/BasicsGate";
import { SessionGuard } from "@/components/auth/SessionGuard";
import { OutOfCreditsDialog } from "@/components/plans/OutOfCreditsDialog";
import { UpgradeHost } from "@/components/plans/UpgradeHost";
import { Suspense } from "react";
import { display } from "@/components/marketing/display-font";

/**
 * The Builder and Studio own the full viewport — no app sidebar, no top nav.
 *
 * A route group changes no URLs, so middleware.ts's "/studio" prefix still
 * protects everything under here exactly as it did under (app). PlanTracker
 * stays for analytics parity with (app)/layout.tsx; GuidedTour does not,
 * since its steps point at sidebar nav items that are absent here.
 */
export default function BuilderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-app-shell data-app-ui className={`${display.variable} flex h-dvh flex-col overflow-hidden bg-background text-on-background`}>
      {/* The page under this one-screen layout never scrolls — see ViewportLock. */}
      <ViewportLock />
      <BasicsGate>{children}</BasicsGate>
      <PlanTracker />
      <PolicyUpdatePrompt />
      <SessionGuard />
      <OutOfCreditsDialog />
      {/* Every "Upgrade to Premium" in here opens this; without it they did
          nothing. Reads ?upgrade=1, so it waits for the URL. */}
      <Suspense fallback={null}>
        <UpgradeHost />
      </Suspense>
    </div>
  );
}
