"use client";
import { BTN_QUIET, BTN_SM } from "@/components/ui/controls";
import { useQuery } from "@tanstack/react-query";
import type { AdminLog } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { changedAt, logLabel } from "./changes";

const TH = "px-md py-sm font-medium";
const TD = "px-md py-sm text-body-sm text-on-surface";

/**
 * Everything admins did on this page, newest first: who, what, and to which
 * customer. Changes customers make themselves are on the Users tab instead.
 */
export function LogsTab({ denied }: { denied: React.ReactNode }) {
  const { data, isLoading, error, refetch } = useQuery<AdminLog[]>({
    queryKey: ["admin-logs"],
    queryFn: () => apiClient.getAdminLogs(),
    retry: false,
    // An action on another tab is here as soon as this one opens.
    staleTime: 0,
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;
  if (error)
    return (
      <div role="alert" className="flex items-center gap-sm text-body-sm text-error">
        Logs could not be loaded.
        <button onClick={() => void refetch()} className={`${BTN_QUIET} ${BTN_SM}`}>Try again</button>
      </div>
    );

  return (
    <div className="flex flex-col gap-md">
      <p role="status" className="text-body-sm text-on-surface-variant">
        {isLoading
          ? "Loading..."
          : data?.length
            ? "Actions by admins, latest first. Up to 500 are shown."
            : "No admin actions yet."}
      </p>
      {data && data.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface-container-lowest">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low text-label-sm text-on-surface-variant">
                <th className={TH}>Time</th>
                <th className={TH}>Admin</th>
                <th className={TH}>Action</th>
                <th className={TH}>User</th>
                <th className={TH}>Details</th>
              </tr>
            </thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className={`${TD} whitespace-nowrap`}>{changedAt(l.created_at)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{l.admin_email}</td>
                  <td className={`${TD} whitespace-nowrap font-medium`}>{logLabel(l.action)}</td>
                  <td className={`${TD} whitespace-nowrap`}>
                    {l.account_id === null ? "-" : (l.account_name ?? l.account_email ?? "Deleted account")}
                    {l.account_name && (
                      <div className="text-label-sm text-on-surface-variant">{l.account_email}</div>
                    )}
                  </td>
                  <td className={`${TD} min-w-[200px]`}>{l.detail ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
