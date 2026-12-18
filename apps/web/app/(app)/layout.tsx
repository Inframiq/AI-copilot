import { Sidebar } from "@/components/layout/Sidebar";
import { TopNav } from "@/components/layout/TopNav";
import { PageTransition } from "@/components/PageTransition";
import { GuidedTour } from "@/components/tour/GuidedTour";
import { PlanTracker } from "@/components/analytics/PlanTracker";
import { PolicyUpdatePrompt } from "@/components/legal/PolicyUpdatePrompt";
import { ViewportLock } from "@/components/layout/ViewportLock";
import { BasicsGate } from "@/components/auth/BasicsGate";
import { SessionGuard } from "@/components/auth/SessionGuard";
import { OutOfCreditsDialog } from "@/components/plans/OutOfCreditsDialog";
import { PaymentReconciler } from "@/components/plans/PaymentReconciler";
import { UpgradeHost } from "@/components/plans/UpgradeHost";
import { Suspense } from "react";
import { display } from "@/components/marketing/display-font";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-app-shell data-app-ui className={`${display.variable} text-on-background h-full flex flex-col md:flex-row overflow-hidden relative z-[1]`}>
      {/* The page under this one-screen layout never scrolls — see ViewportLock. */}
      <ViewportLock />
      <Sidebar />
      <main className="flex-1 md:ml-[var(--sidebar-w)] flex flex-col h-dvh overflow-y-auto overscroll-y-contain scrollbar-none overflow-x-hidden w-full pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-0 transition-[margin] duration-300">
        <TopNav />
        <PageTransition><BasicsGate>{children}</BasicsGate></PageTransition>
      </main>
      <GuidedTour />
      <PlanTracker />
      <PolicyUpdatePrompt />
      <SessionGuard />
      <OutOfCreditsDialog />
      <PaymentReconciler />
      {/* Reads ?upgrade=1, so it waits for the URL like any search-param reader. */}
      <Suspense fallback={null}>
        <UpgradeHost />
      </Suspense>
    </div>
  );
}
