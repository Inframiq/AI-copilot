"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockSimple } from "@phosphor-icons/react";
import { AdminShell, TAB_IDS, type Tab } from "@/components/admin/AdminShell";
import { AnalyticsTab } from "@/components/admin/AnalyticsAdmin";
import { CouponsTab } from "@/components/admin/CouponsAdmin";
import { DeletionRequestsTab } from "@/components/admin/DeletionAdmin";
import { FeedbackTab } from "@/components/admin/FeedbackAdmin";
import { LogsTab } from "@/components/admin/LogsAdmin";
import { OverviewTab, useDeletionRequests } from "@/components/admin/OverviewAdmin";
import {
  DuplicatePaymentsTab,
  SupportRequestsTab,
  useDuplicatePayments,
  useSupportRequestsAdmin,
} from "@/components/admin/SupportAdmin";
import { UsersTab } from "@/components/admin/UsersAdmin";
import { BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { apiClient, ApiError } from "@/lib/api-client";
import { leaveSignedOut, signOutHere } from "@/lib/supabase";

// Admin-only — every endpoint here returns 403 for any account not in the
// backend's ADMIN_EMAILS allowlist, surfaced below as a plain "no access"
// state rather than gating navigation to this route client-side.
/**
 * The middleware already refuses this page to anyone the API doesn't call an
 * admin (a bare 403, before this page is sent). This is the same check in
 * the browser: nothing of the dashboard is drawn until the API says yes.
 */
export default function AdminPage() {
  const access = useQuery({
    queryKey: ["admin-access"],
    queryFn: () => apiClient.checkAdminAccess(),
    retry: false,
    staleTime: Infinity,
  });
  if (access.isSuccess) return <AdminDashboard />;
  if (access.isError) {
    const refused = access.error instanceof ApiError && (access.error.status === 401 || access.error.status === 403);
    return (
      <div className="min-h-screen grid place-items-center">
        <h1 className="text-body-lg font-semibold text-on-surface">
          {refused ? "403 Forbidden" : "Admin could not be reached. Reload to try again."}
        </h1>
      </div>
    );
  }
  return null;
}

/** The section named after the # of the address, so a refresh stays on it. */
const tabInAddress = (): Tab => TAB_IDS.find((id) => `#${id}` === window.location.hash) ?? "overview";

function AdminDashboard() {
  const [tab, setTab] = useState<Tab>(tabInAddress);
  const queryClient = useQueryClient();
  // Counts beside the sections, and a banner for anyone charged twice,
  // whichever is open.
  const support = useSupportRequestsAdmin();
  const duplicates = useDuplicatePayments();
  const deletion = useDeletionRequests();
  // The LUT behind dollar checkout: a warning in its last 30 days, an
  // error once dollars are switched on but closed.
  const lut = useQuery({ queryKey: ["admin-lut-alert"], queryFn: () => apiClient.getLutAlert(), staleTime: 60 * 60 * 1000 });
  const refunds = duplicates.data?.filter((d) => !d.resolved_at).length ?? 0;

  function open(next: Tab) {
    setTab(next);
    window.history.replaceState(null, "", `#${next}`);
    window.scrollTo?.(0, 0);
  }

  // Admin-only accounts are kept off every other page (middleware.ts),
  // Account included, so this is their only way out.
  async function handleSignOut() {
    await signOutHere();
    queryClient.clear();
    leaveSignedOut();
  }

  const denied = <AccessDenied />;
  return (
    <AdminShell
      tab={tab}
      onTab={open}
      waiting={{
        support: support.data?.filter((r) => r.status === "open").length ?? 0,
        "charged-twice": refunds,
        deletion: deletion.data?.filter((r) => r.status === "open").length ?? 0,
      }}
      onSignOut={() => void handleSignOut()}
    >
      {lut.data?.message && (
        <div
          role="alert"
          className={`rounded-xl border px-md py-3 text-body-md text-on-surface ${
            lut.data.level === "error" ? "border-error/30 bg-error-container" : "border-tertiary/30 bg-tertiary-fixed/40"
          }`}
        >
          {lut.data.message}
        </div>
      )}

      {/* The Overview says so itself, at the top. */}
      {refunds > 0 && tab !== "charged-twice" && tab !== "overview" && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-sm rounded-xl border border-error/30 bg-error-container px-md py-sm">
          <span className="text-body-md text-on-surface">{refunds === 1 ? "1 payment to refund" : `${refunds} payments to refund`}</span>
          <button onClick={() => open("charged-twice")} className={`${BTN_SECONDARY} ${BTN_SM}`}>View</button>
        </div>
      )}

      {tab === "overview" ? (
        <OverviewTab onTab={open} />
      ) : tab === "users" ? (
        <UsersTab denied={denied} />
      ) : tab === "logs" ? (
        <LogsTab denied={denied} />
      ) : tab === "analytics" ? (
        <AnalyticsTab denied={denied} />
      ) : tab === "support" ? (
        <SupportRequestsTab denied={denied} />
      ) : tab === "charged-twice" ? (
        <DuplicatePaymentsTab denied={denied} />
      ) : tab === "coupons" ? (
        <CouponsTab denied={denied} />
      ) : tab === "feedback" ? (
        <FeedbackTab denied={denied} />
      ) : (
        <DeletionRequestsTab denied={denied} />
      )}
    </AdminShell>
  );
}

function AccessDenied() {
  return (
    <div className="p-xl flex flex-col items-center justify-center gap-md text-center h-full">
      <LockSimple size={32} className="text-on-surface-variant" />
      <p className="text-body-md text-on-surface-variant">You don&apos;t have access to this page.</p>
    </div>
  );
}
