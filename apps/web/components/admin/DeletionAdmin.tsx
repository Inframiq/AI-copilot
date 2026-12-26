"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DeletionRequestAdmin, DeletionRequestStatus } from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { BTN_PRIMARY, BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";
import { NoteSheet } from "./NoteSheet";
import { useDeletionRequests } from "./OverviewAdmin";
import { changedAt } from "./changes";
import { Nothing, Pill, TabHeader } from "./parts";

/**
 * Requests from the public /data-deletion page. Anyone can send one, so
 * nothing here deletes anything: confirm by email that the request came from
 * the address given, delete the data (for an account, via Supabase or the
 * user's own Account page), then record the outcome.
 */
export function DeletionRequestsTab({ denied }: { denied: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useDeletionRequests();
  const [closing, setClosing] = useState<{ item: DeletionRequestAdmin; status: "completed" | "declined" } | null>(null);
  const update = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: DeletionRequestStatus; note: string | null }) =>
      apiClient.updateDeletionRequest(id, status, note),
    onSuccess: () => {
      setClosing(null);
      return queryClient.invalidateQueries({ queryKey: ["deletion-requests-admin"] });
    },
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;
  const open = data?.filter((r) => r.status === "open").length ?? 0;
  const failed = update.isError ? (update.error instanceof Error ? update.error.message : "Could not save.") : null;

  function ask(item: DeletionRequestAdmin, status: "completed" | "declined") {
    update.reset();
    setClosing({ item, status });
  }

  return (
    <>
      {closing && (
        <NoteSheet
          title={closing.status === "completed" ? "Mark completed" : "Decline request"}
          question={closing.status === "completed" ? "What was deleted, and how was the requester verified?" : "Why was this declined? This is kept as the record."}
          initial={closing.item.resolution_note ?? ""}
          action={closing.status === "completed" ? "Mark completed" : "Decline"}
          busy={update.isPending}
          error={failed}
          onSave={(note) => update.mutate({ id: closing.item.id, status: closing.status, note })}
          onClose={() => setClosing(null)}
        />
      )}
      <TabHeader
        title="Deletion requests"
        note={
          isLoading
            ? "Loading..."
            : error
              ? "Deletion requests could not be loaded. Reload to try again."
              : `${open} open of ${data?.length ?? 0}. Reply within 7 days to verify, and finish within 30 days of confirmation.`
        }
      />
      {failed && !closing && <p role="alert" className="text-body-sm text-error">{failed}</p>}
      {data && data.length === 0 && <Nothing>No deletion requests yet.</Nothing>}
      {data?.map((r) => (
        <article key={r.id} className={`${PANEL} flex flex-col gap-md p-md sm:p-lg`}>
          <div className="flex items-start justify-between gap-md">
            <div className="min-w-0">
              <h2 className="text-headline-md text-on-surface [overflow-wrap:anywhere]">{r.email}</h2>
              <p className="mt-0.5 text-body-sm text-on-surface-variant">
                {r.name && `${r.name} · `}
                {changedAt(r.created_at)}
              </p>
            </div>
            <Pill tone={r.status === "open" ? "red" : r.status === "completed" ? "green" : "plain"}>
              {r.status === "open" ? "Open" : r.status === "completed" ? "Completed" : "Declined"}
            </Pill>
          </div>
          <p className="max-w-[44rem] whitespace-pre-wrap text-body-lg text-on-surface [overflow-wrap:anywhere]">{r.details ?? "No details given."}</p>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <p className="text-body-sm text-on-surface-variant">
              {r.requester_type === "account_holder" ? "Says they have an account" : "Says they aren't a user"}
              {". "}
              <span className={r.has_account ? "font-semibold text-on-surface" : ""}>{r.has_account ? "Account found." : "No account with this email."}</span>
            </p>
            {r.status === "open" ? (
              <div className="flex gap-sm">
                <button onClick={() => ask(r, "declined")} disabled={update.isPending} className={`${BTN_SECONDARY} ${BTN_SM}`}>Decline</button>
                <button onClick={() => ask(r, "completed")} disabled={update.isPending} className={`${BTN_PRIMARY} ${BTN_SM}`}>Mark completed</button>
              </div>
            ) : (
              <button onClick={() => update.mutate({ id: r.id, status: "open", note: r.resolution_note })} disabled={update.isPending} className={`${BTN_SECONDARY} ${BTN_SM}`}>Reopen</button>
            )}
          </div>
          {r.status !== "open" && (r.resolution_note || r.resolved_at) && (
            <p className="whitespace-pre-wrap border-t border-line pt-3 text-body-sm text-on-surface-variant [overflow-wrap:anywhere]">
              {r.resolved_at && `${changedAt(r.resolved_at)}. `}
              {r.resolution_note}
            </p>
          )}
        </article>
      ))}
    </>
  );
}
