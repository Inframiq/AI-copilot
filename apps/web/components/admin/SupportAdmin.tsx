"use client";
import { BTN_PRIMARY, BTN_SECONDARY, BTN_SM, FIELD } from "@/components/ui/controls";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  DuplicatePaymentAdmin,
  SupportRequestAdmin,
  SupportStatus,
} from "@career-copilot/types";
import { apiClient, ApiError } from "@/lib/api-client";
import { money } from "@/lib/pricing";
import { categoryLabel } from "@/components/support/HelpButton";

const amount = (units: number, currency: string) => (currency === "INR" ? `₹${money(units)}` : `${currency} ${money(units)}`);
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
      })
    : "-";

export const SUPPORT_ADMIN_KEY = ["support-requests-admin"];
export const DUPLICATES_ADMIN_KEY = ["duplicate-payments-admin"];

export function useSupportRequestsAdmin() {
  return useQuery<SupportRequestAdmin[]>({
    queryKey: SUPPORT_ADMIN_KEY,
    queryFn: () => apiClient.getSupportRequestsAdmin(),
    retry: false,
  });
}

export function useDuplicatePayments() {
  return useQuery<DuplicatePaymentAdmin[]>({
    queryKey: DUPLICATES_ADMIN_KEY,
    queryFn: () => apiClient.getDuplicatePayments(),
    retry: false,
  });
}

/**
 * Customers' questions and issues (POST /support). Reply here: the customer
 * reads it in the app's "Need help?" panel, with a dot on the button until
 * they do. Payment and credits requests show the account's plan and newest
 * payments beside them.
 */
export function SupportRequestsTab({ denied }: { denied: React.ReactNode }) {
  const { data, isLoading, error } = useSupportRequestsAdmin();
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;
  const open = data?.filter((r) => r.status === "open").length ?? 0;
  return (
    <div className="flex flex-col gap-md">
      <p className="text-body-sm text-on-surface-variant">
        {isLoading ? "Loading..." : `${open} waiting for a reply, of ${data?.length ?? 0}.`}
      </p>
      {data && data.length === 0 && <p className="text-body-sm text-on-surface-variant">No support requests yet.</p>}
      {/* Keyed by the thread's length too: a customer's reopening clears the
          reply, and the reply box starts empty for the new one. */}
      {data?.map((r) => <SupportCard key={`${r.id}:${r.thread?.length ?? 0}`} item={r} />)}
    </div>
  );
}

function SupportCard({ item }: { item: SupportRequestAdmin }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState(item.reply ?? "");
  const update = useMutation({
    mutationFn: ({ status, text }: { status: SupportStatus; text: string | null }) =>
      apiClient.updateSupportRequest(item.id, status, text),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SUPPORT_ADMIN_KEY }),
  });
  const changed = reply.trim() !== "" && reply.trim() !== (item.reply ?? "");

  return (
    <article className="rounded-2xl border border-line bg-surface-container-lowest p-md flex flex-col gap-sm">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div className="flex items-center gap-sm">
          <span className="text-label-md font-semibold text-on-surface">{categoryLabel(item.category)}</span>
          <span
            className={`text-label-sm font-semibold ${
              item.status === "open" ? "text-error" : item.status === "answered" ? "text-primary" : "text-on-surface-variant"
            }`}
          >
            {item.status === "open" ? "Open" : item.status === "answered" ? "Answered" : "Closed"}
          </span>
        </div>
        <span className="text-label-sm text-on-surface-variant">{when(item.created_at)}</span>
      </div>
      <div className="text-label-sm text-on-surface-variant">
        {item.email ?? "No email"}
        {item.page && <> · sent from {item.page}</>}
      </div>
      <p className="text-body-sm text-on-surface whitespace-pre-wrap break-words">{item.message}</p>
      {/* `?.`: the web app can deploy before the API that sends it. */}
      {item.thread?.length > 0 && (
        <ol className="flex flex-col gap-xs border-l-2 border-line pl-sm">
          {item.thread.map((entry, i) => (
            <li key={i} className="flex flex-col gap-0.5">
              <span
                className={`text-label-sm font-semibold ${entry.by === "support" ? "text-primary" : "text-error"}`}
              >
                {entry.by === "support" ? "Reply sent" : "Customer reopened"}
                <span className="font-normal text-on-surface-variant">, {when(entry.at)}</span>
              </span>
              <p className="text-body-sm text-on-surface whitespace-pre-wrap break-words">{entry.text}</p>
            </li>
          ))}
        </ol>
      )}

      {item.account && (
        <p className="text-label-sm text-on-surface-variant">
          Account: {item.account.plan}
          {item.account.status !== "active" && ` (${item.account.status})`}, {item.account.credits_remaining} credits
          {item.account.current_period_end && `, Premium until ${when(item.account.current_period_end)}`}
        </p>
      )}
      {item.payments.length > 0 && (
        <ul className="rounded-xl border border-line divide-y divide-line">
          {item.payments.map((p) => (
            <li key={p.order_id} className="px-sm py-xs flex flex-col gap-0.5 text-label-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-sm">
                <span className="text-on-surface font-semibold">
                  {amount(p.amount, p.currency)}
                  {p.mode !== "live" && <span className="text-on-surface-variant font-normal"> (test)</span>}
                  <span className="font-normal">, {p.status}</span>
                  {p.granted_at && <span className="text-on-surface-variant font-normal">, Premium added</span>}
                  {p.refunded_amount > 0 && (
                    <span className="font-normal">, {amount(p.refunded_amount, p.currency)} refunded</span>
                  )}
                  {p.dispute_status && <span className="text-error font-normal">, dispute {p.dispute_status}</span>}
                </span>
                <span className="text-on-surface-variant">{when(p.created_at)}</span>
              </div>
              <span className="tabular-nums text-on-surface-variant break-all">{p.order_id}</span>
              {p.payment_id && <span className="tabular-nums text-on-surface-variant break-all">{p.payment_id}</span>}
            </li>
          ))}
        </ul>
      )}

      <label className="flex flex-col gap-xs">
        <span className="text-label-sm font-semibold text-on-surface-variant">
          Reply{item.replied_at ? ` (last sent ${when(item.replied_at)})` : ""}
        </span>
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="The customer reads this in the app."
          className={`${FIELD} px-3 py-sm w-full resize-y`}
        />
      </label>
      {update.isError && (
        <p className="text-label-sm text-error">
          {update.error instanceof Error ? update.error.message : "Could not save."}
        </p>
      )}
      <div className="flex flex-wrap gap-sm justify-end">
        {item.status !== "closed" ? (
          <button
            onClick={() => update.mutate({ status: "closed", text: changed ? reply : null })}
            disabled={update.isPending}
            className={`${BTN_SECONDARY} ${BTN_SM}`}
          >
            {changed ? "Send reply and close" : "Close"}
          </button>
        ) : (
          <button
            onClick={() => update.mutate({ status: "open", text: null })}
            disabled={update.isPending}
            className={`${BTN_SECONDARY} ${BTN_SM}`}
          >
            Reopen
          </button>
        )}
        <button
          onClick={() => update.mutate({ status: "answered", text: reply })}
          disabled={update.isPending || !changed}
          className={`${BTN_PRIMARY} ${BTN_SM}`}
        >
          Send reply
        </button>
      </div>
    </article>
  );
}

/**
 * Payments to refund: customers charged twice for one order (a second
 * payment Razorpay captured after another had already added Premium), and
 * cards issued in India that paid a US dollar order, which add nothing
 * (the user, 2026-12-18). Each is refunded by hand in the Razorpay
 * Dashboard; a full refund there closes it here on its own.
 */
export function DuplicatePaymentsTab({ denied }: { denied: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useDuplicatePayments();
  const update = useMutation({
    mutationFn: ({ id, resolved, note }: { id: string; resolved: boolean; note: string | null }) =>
      apiClient.updateDuplicatePayment(id, resolved, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DUPLICATES_ADMIN_KEY }),
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;

  function resolve(d: DuplicatePaymentAdmin) {
    const note = window.prompt("How was this settled? (Kept as the record.)", d.resolution_note ?? "");
    if (note === null) return;
    update.mutate({ id: d.id, resolved: true, note: note.trim() || null });
  }

  const open = data?.filter((d) => !d.resolved_at).length ?? 0;
  return (
    <div className="flex flex-col gap-md">
      <p className="text-body-sm text-on-surface-variant">
        {isLoading
          ? "Loading..."
          : `${open} to refund, of ${data?.length ?? 0}. Refund each payment ID in full from the Razorpay Dashboard; a full refund closes it here automatically.`}
      </p>
      {data && data.length === 0 && <p className="text-body-sm text-on-surface-variant">No payment to refund.</p>}
      {data?.map((d) => (
        <article
          key={d.id}
          className={`rounded-2xl border bg-surface-container-lowest p-md flex flex-col gap-xs ${
            d.resolved_at ? "border-line" : "border-error/40"
          }`}
        >
          <div className="flex items-start justify-between gap-sm">
            <div className="min-w-0">
              <span className="text-label-sm text-on-surface-variant">Payment to refund</span>
              <div className="tabular-nums text-body-sm font-semibold text-on-surface break-all">{d.payment_id}</div>
            </div>
            <span className={`shrink-0 text-label-sm font-semibold ${d.resolved_at ? "text-on-surface-variant" : "text-error"}`}>
              {d.resolved_at ? "Settled" : "To refund"}
            </span>
          </div>
          <div className="text-label-sm font-semibold text-on-surface">
            {d.reason === "indian_card"
              ? "Card issued in India paid in US dollars. Premium was not added."
              : "Paid twice for one order. Premium was added once."}
          </div>
          <div className="text-body-sm text-on-surface">
            {amount(d.amount, d.currency)}
            {d.mode !== "live" && <span className="text-on-surface-variant"> (test)</span>}
            {d.refunded_amount > 0 && <span className="text-on-surface-variant">, {amount(d.refunded_amount, d.currency)} refunded</span>}
          </div>
          <div className="text-label-sm text-on-surface-variant break-all">{d.email ?? d.user_id}</div>
          <div className="text-label-sm text-on-surface-variant">
            Order <span className="tabular-nums break-all">{d.order_id}</span>
          </div>
          <div className="text-label-sm text-on-surface-variant">
            Found {when(d.detected_at)}
            {d.resolved_at && <>, settled {when(d.resolved_at)}</>}
          </div>
          {d.resolution_note && (
            <p className="text-label-sm text-on-surface-variant whitespace-pre-wrap">{d.resolution_note}</p>
          )}
          <div className="flex justify-end">
            {d.resolved_at ? (
              <button
                onClick={() => update.mutate({ id: d.id, resolved: false, note: d.resolution_note })}
                disabled={update.isPending}
                className={`${BTN_SECONDARY} ${BTN_SM}`}
              >
                Reopen
              </button>
            ) : (
              <button
                onClick={() => resolve(d)}
                disabled={update.isPending}
                className={`${BTN_SECONDARY} ${BTN_SM}`}
              >
                Mark settled
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
