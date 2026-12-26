"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CaretRight, MagnifyingGlass } from "@phosphor-icons/react";
import type { AdminUser } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { FOCUS_RING } from "@/lib/focus";
import { BTN_MD, BTN_QUIET, BTN_SECONDARY, BTN_SM, FIELD, PANEL, SEGMENTS, segment } from "@/components/ui/controls";
import { ExtendPremiumSheet, canExtend, endDate } from "./ExtendPremium";
import { UserDetailsSheet, planLabel } from "./UserDetails";
import { changeLabel, changedAt } from "./changes";
import { Initials, Nothing, Pill, TabHeader } from "./parts";

const KINDS = [
  { id: "all", label: "All", is: () => true },
  { id: "paid", label: "Paid", is: (u: AdminUser) => u.plan === "premium" && u.paid },
  { id: "hand", label: "By hand", is: (u: AdminUser) => u.plan === "premium" && !u.paid },
  { id: "free", label: "Free", is: (u: AdminUser) => u.plan !== "premium" },
] as const;

/** Rows drawn at a time: enough to scan, never the whole list at once. */
const PAGE = 25;

/**
 * Every account, the latest change first. A row is for reading; what an admin
 * can do to an account is in its record, which the row opens.
 */
export function UsersTab({ denied }: { denied: React.ReactNode }) {
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all");
  const [rows, setRows] = useState(PAGE);

  const { data, isLoading, error, refetch } = useQuery<AdminUser[]>({
    queryKey: ["admin-users"],
    queryFn: () => apiClient.getAdminUsers(),
    retry: false,
    // The latest change first, as the API sends them. An admin's own click
    // updates the row where it is, so rows don't move under the pointer; the
    // order catches up the next time the tab opens.
    staleTime: 0,
  });

  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;
  const wanted = search.trim().toLowerCase();
  const found = (data ?? []).filter((u) => !wanted || [u.name, u.email].some((v) => v?.toLowerCase().includes(wanted)));
  const shown = found.filter(KINDS.find((k) => k.id === kind)!.is);
  const some = wanted !== "" || kind !== "all";
  const viewing = data?.find((u) => u.id === viewingId);
  const extending = data?.find((u) => u.id === extendingId && u.current_period_end !== null);

  return (
    <>
      {viewing && (
        <UserDetailsSheet
          key={viewing.id}
          user={viewing}
          onClose={() => setViewingId(null)}
          onExtend={() => {
            setViewingId(null);
            setExtendingId(viewing.id);
          }}
        />
      )}
      {extending && <ExtendPremiumSheet key={extending.id} user={extending} onClose={() => setExtendingId(null)} />}

      <TabHeader
        title="Users"
        note={
          <p role="status">
            {isLoading
              ? "Loading..."
              : error
                ? "Users could not be loaded."
                : `${some ? `${shown.length} of ` : ""}${data?.length ?? 0} user${data?.length === 1 ? "" : "s"}, latest change first`}
          </p>
        }
      />
      {error && <button onClick={() => void refetch()} className={`${BTN_SECONDARY} ${BTN_MD} self-start`}>Try again</button>}

      {data && data.length > 0 && (
        <div className="flex flex-col gap-sm md:flex-row md:items-center md:justify-between">
          <div role="group" aria-label="Plan" className={SEGMENTS}>
            {KINDS.map((k) => (
              <button
                key={k.id}
                onClick={() => { setKind(k.id); setRows(PAGE); }}
                aria-pressed={kind === k.id}
                className={`${segment(kind === k.id)} max-sm:px-1.5`}
              >
                {k.label}
                <span className="font-normal tabular opacity-70">{found.filter(k.is).length}</span>
              </button>
            ))}
          </div>
          <label className="relative w-full md:w-80">
            <span className="sr-only">Search users</span>
            <MagnifyingGlass size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setRows(PAGE); }}
              placeholder="Search by name or email"
              autoComplete="off"
              spellCheck={false}
              className={`${FIELD} h-10 w-full pl-9 pr-3`}
            />
          </label>
        </div>
      )}

      {data && shown.length === 0 && <Nothing>{wanted ? "No user matches this search." : "No users here."}</Nothing>}

      {shown.length > 0 && (
        <div className={`${PANEL} overflow-hidden`}>
          <table className="w-full border-collapse md:table-fixed text-left">
            <thead className="max-md:sr-only">
              <tr className="border-b border-line text-label-sm text-on-surface-variant">
                <th className="px-lg py-3 font-medium">User</th>
                <th className="w-[21%] px-md py-3 font-medium">Plan</th>
                <th className="w-[19%] px-md py-3 font-medium">Credits left</th>
                <th className="w-[23%] px-md py-3 font-medium">Last change</th>
                <th className="w-12"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, rows).map((u) => {
                const paying = u.plan === "premium" && u.paid;
                const left = u.credits_allotment > 0 ? Math.min(100, (u.credits_remaining / u.credits_allotment) * 100) : 0;
                return (
                  // The whole row opens the record; the name is a button too,
                  // for the keyboard.
                  <tr
                    key={u.id}
                    onClick={() => setViewingId(u.id)}
                    className="group cursor-pointer border-t border-line transition-colors first:border-t-0 hover:bg-surface-container-low"
                  >
                    <td className="py-3 pl-md pr-sm max-md:w-full max-md:max-w-0 sm:pl-lg sm:pr-md">
                      <span className="flex min-w-0 items-center gap-3">
                        <Initials name={u.name} email={u.email} strong={paying} />
                        <button type="button" aria-haspopup="dialog" title={u.email ?? undefined} className={`min-w-0 rounded-sm text-left ${FOCUS_RING}`}>
                          {u.name && <span className="block truncate text-label-md font-semibold text-on-surface">{u.name}</span>}
                          <span className={`block truncate ${u.name ? "text-label-sm font-normal text-on-surface-variant" : "text-label-md font-semibold text-on-surface"}`}>
                            {u.email ?? "-"}
                          </span>
                        </button>
                      </span>
                    </td>
                    <td className="py-3 pr-md max-md:text-right md:px-md">
                      <span className="inline-flex flex-wrap gap-1 max-md:justify-end">
                        {u.plan === "premium" ? <Pill tone={paying ? "blue" : "plain"}>{planLabel(u)}</Pill> : <span className="text-body-sm text-on-surface-variant">Free</span>}
                        {u.status !== "active" && <Pill tone="red">Inactive</Pill>}
                      </span>
                      {canExtend(u) && (
                        <span className="mt-1 block whitespace-nowrap text-label-sm font-normal text-on-surface-variant">Ends {endDate(u.current_period_end as string)}</span>
                      )}
                      <span className="mt-0.5 block text-label-sm font-normal text-on-surface-variant md:hidden">{u.credits_remaining} credits</span>
                    </td>
                    <td className="px-md py-3 max-md:hidden">
                      <span className="block whitespace-nowrap text-body-sm tabular text-on-surface">{u.credits_remaining} of {u.credits_allotment}</span>
                      <span aria-hidden className="mt-1.5 block h-1.5 max-w-28 overflow-hidden rounded-full bg-surface-container">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${left}%` }} />
                      </span>
                    </td>
                    <td className="px-md py-3 text-body-sm text-on-surface max-md:hidden">
                      {u.last_change ? changeLabel(u.last_change) : "-"}
                      {u.last_change_at && <div className="text-label-sm font-normal text-on-surface-variant">{changedAt(u.last_change_at)}</div>}
                    </td>
                    <td className="pr-md max-md:hidden">
                      <CaretRight aria-hidden size={16} weight="bold" className="text-outline transition-colors group-hover:text-primary" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {shown.length > rows && (
        <button onClick={() => setRows(rows + 100)} className={`${BTN_QUIET} ${BTN_SM} self-center`}>
          Show more, {shown.length - rows} left
        </button>
      )}
    </>
  );
}
