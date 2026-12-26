"use client";
import { BTN_QUIET, BTN_SM, PANEL } from "@/components/ui/controls";
import { useQuery } from "@tanstack/react-query";
import type { AdminLog } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { Nothing, TabHeader } from "./parts";
import { changedAt, logLabel } from "./changes";

const TH = "px-md py-3 font-medium first:pl-lg last:pr-lg";
// A row of a table from md; on a phone, the same cells laid out as an entry.
const TD = "text-body-md text-on-surface md:px-md md:py-3 md:first:pl-lg md:last:pr-lg";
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
    <>
      <TabHeader
        title="Logs"
        note={
          <p role="status">
            {isLoading ? "Loading..." : data?.length ? "Actions by admins, latest first. Up to 500 are shown." : "Actions by admins appear here."}
          </p>
        }
      />
      {data && data.length === 0 && <Nothing>No admin actions yet.</Nothing>}
      {data && data.length > 0 && (
        <div className={`${PANEL} overflow-hidden`}>
          <table className="w-full border-collapse text-left max-md:block">
            <thead className="max-md:sr-only">
              <tr className="text-label-sm text-on-surface-variant">
                <th className={`${TH} w-[19%]`}>Time</th>
                <th className={`${TH} w-[22%]`}>Admin</th>
                <th className={`${TH} w-[21%]`}>Action</th>
                <th className={`${TH} w-[22%]`}>User</th>
                <th className={TH}>Details</th>
              </tr>
            </thead>
            <tbody className="max-md:block max-md:divide-y max-md:divide-line">
              {data.map((l) => (
                <tr key={l.id} className="align-top max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-md max-md:gap-y-0.5 max-md:px-md max-md:py-3 md:border-t md:border-line">
                  <td className={`${TD} text-on-surface-variant max-md:order-2 max-md:text-body-sm`}>{changedAt(l.created_at)}</td>
                  <td className={`${TD} text-on-surface-variant max-md:order-5 max-md:col-span-2 max-md:text-body-sm [overflow-wrap:anywhere]`}>{l.admin_email}</td>
                  <td className={`${TD} font-semibold max-md:order-1`}>{logLabel(l.action)}</td>
                  <td className={`${TD} max-md:order-3 max-md:col-span-2 [overflow-wrap:anywhere] ${l.account_id === null ? "max-md:hidden" : ""}`}>
                    {l.account_id === null ? "-" : (l.account_name ?? l.account_email ?? "Deleted account")}
                    {l.account_name && <div className="text-label-sm font-normal text-on-surface-variant">{l.account_email}</div>}
                  </td>
                  <td className={`${TD} max-md:order-4 max-md:col-span-2 max-md:text-body-sm [overflow-wrap:anywhere] ${l.detail ? "" : "max-md:hidden"}`}>{l.detail ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
