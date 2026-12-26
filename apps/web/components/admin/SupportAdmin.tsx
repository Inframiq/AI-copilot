"use client";
import { BTN_PRIMARY, BTN_SECONDARY, BTN_SM, FIELD, PANEL, ROW } from "@/components/ui/controls";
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
import { NoteSheet } from "./NoteSheet";
import { Initials, Nothing, Pill, TabHeader } from "./parts";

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
  // Waiting ones in full, the longest wait first; the rest are a line each.
  const open = (data?.filter((r) => r.status === "open") ?? []).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const done = data?.filter((r) => r.status !== "open") ?? [];
  // Keyed by the thread's length too: a customer's reopening clears the
  // reply, and the reply box starts empty for the new one.
  const card = (r: SupportRequestAdmin) => <SupportCard key={`${r.id}:${r.thread?.length ?? 0}`} item={r} />;
  return (
    <>
      <TabHeader
        title="Support"
        note={isLoading ? "Loading..." : error ? "Support requests could not be loaded. Reload to try again." : `${open.length} waiting for a reply, of ${data?.length ?? 0}.`}
      />
      {data && data.length === 0 && <Nothing>No support requests yet.</Nothing>}
      {open.map(card)}
      {done.length > 0 && <h2 className="mt-sm text-headline-md text-on-surface">Answered and closed</h2>}
      {done.length > 0 && <div className="flex flex-col gap-sm">{done.map(card)}</div>}
    </>
  );
}

function SupportCard({ item }: { item: SupportRequestAdmin }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState(item.reply ?? "");
  const [shown, setShown] = useState(item.status === "open");
  const update = useMutation({
    mutationFn: ({ status, text }: { status: SupportStatus; text: string | null }) =>
      apiClient.updateSupportRequest(item.id, status, text),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SUPPORT_ADMIN_KEY }),
  });
  const changed = reply.trim() !== "" && reply.trim() !== (item.reply ?? "");

  const state = (
    <Pill tone={item.status === "open" ? "red" : item.status === "answered" ? "blue" : "plain"}>
      {item.status === "open" ? "Open" : item.status === "answered" ? "Answered" : "Closed"}
    </Pill>
  );

  if (!shown)
    return (
      <button onClick={() => setShown(true)} className={`${PANEL} flex w-full items-center gap-3 px-md py-3 text-left sm:px-lg ${ROW}`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label-md font-semibold text-on-surface">{item.message}</span>
          <span className="block truncate text-label-sm font-normal text-on-surface-variant">
            {categoryLabel(item.category)} · {item.email ?? "No email"}
          </span>
        </span>
        <span className="shrink-0 text-label-sm font-normal text-on-surface-variant max-sm:hidden">{when(item.created_at)}</span>
        {state}
      </button>
    );

  const beside = item.account || item.payments.length > 0;
  return (
    <article className={`${PANEL} grid grid-cols-1 gap-lg p-md sm:p-lg ${beside ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
      <div className="flex min-w-0 flex-col gap-md">
      <div className="flex items-start gap-3">
        <Initials email={item.email} />
        <div className="min-w-0 flex-1">
          <h2 className="text-label-md font-semibold text-on-surface">{categoryLabel(item.category)}</h2>
          <p className="text-label-sm font-normal text-on-surface-variant [overflow-wrap:anywhere]">
            {item.email ?? "No email"} · {when(item.created_at)}
            {item.page && ` · from ${item.page}`}
          </p>
        </div>
        {state}
      </div>
      <p className="whitespace-pre-wrap text-body-lg text-on-surface [overflow-wrap:anywhere]">{item.message}</p>
      {/* `?.`: the web app can deploy before the API that sends it. */}
      {item.thread?.length > 0 && (
        <ol className="flex flex-col gap-sm border-l-2 border-line pl-md">
          {item.thread.map((entry, i) => (
            <li key={i} className="flex flex-col gap-0.5">
              <span
                className={`text-label-sm font-semibold ${entry.by === "support" ? "text-primary" : "text-error"}`}
              >
                {entry.by === "support" ? "Reply sent" : "Customer reopened"}
                <span className="font-normal text-on-surface-variant">, {when(entry.at)}</span>
              </span>
              <p className="whitespace-pre-wrap text-body-md text-on-surface [overflow-wrap:anywhere]">{entry.text}</p>
            </li>
          ))}
        </ol>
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
      </div>

      {beside && (
        <aside className="flex min-w-0 flex-col self-start gap-md rounded-xl bg-surface-container-low p-md">
          {item.account && (
            <dl className="flex flex-col gap-sm text-body-sm">
              <Fact label="Plan">
                {item.account.plan === "premium" ? "Premium" : "Free"}
                {item.account.status !== "active" && ` (${item.account.status})`}
              </Fact>
              <Fact label="Credits left">{item.account.credits_remaining}</Fact>
              {item.account.current_period_end && <Fact label="Premium until">{when(item.account.current_period_end)}</Fact>}
            </dl>
          )}
          {item.payments.length > 0 && (
            <div className={item.account ? "border-t border-line pt-md" : ""}>
              <h3 className="text-label-sm font-semibold text-on-surface">Latest payments</h3>
              <ul className="mt-sm flex flex-col gap-md">
                {item.payments.map((p) => (
                  <li key={p.order_id} className="flex flex-col gap-0.5 text-label-sm font-normal text-on-surface-variant">
                    <span className="flex items-baseline justify-between gap-sm">
                      <span className="text-body-lg font-semibold tabular text-on-surface">{amount(p.amount, p.currency)}</span>
                      <span>{when(p.created_at)}</span>
                    </span>
                    <span className="text-on-surface">
                      {p.status}
                      {p.mode !== "live" && " (test)"}
                      {p.granted_at ? ", Premium added" : ", Premium not added"}
                      {p.refunded_amount > 0 && `, ${amount(p.refunded_amount, p.currency)} refunded`}
                      {p.dispute_status && <span className="text-error">, dispute {p.dispute_status}</span>}
                    </span>
                    <span className="select-all break-all tabular-nums">{p.order_id}</span>
                    {p.payment_id && <span className="select-all break-all tabular-nums">{p.payment_id}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      )}
    </article>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-md">
      <dt className="shrink-0 text-on-surface-variant">{label}</dt>
      <dd className="text-right font-medium text-on-surface">{children}</dd>
    </div>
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
  const [settling, setSettling] = useState<DuplicatePaymentAdmin | null>(null);
  const update = useMutation({
    mutationFn: ({ id, resolved, note }: { id: string; resolved: boolean; note: string | null }) =>
      apiClient.updateDuplicatePayment(id, resolved, note),
    onSuccess: () => {
      setSettling(null);
      return queryClient.invalidateQueries({ queryKey: DUPLICATES_ADMIN_KEY });
    },
  });
  if (error instanceof ApiError && error.status === 403) return <>{denied}</>;

  const open = data?.filter((d) => !d.resolved_at).length ?? 0;
  const failed = update.isError ? (update.error instanceof Error ? update.error.message : "Could not save.") : null;
  return (
    <>
      {settling && (
        <NoteSheet
          title="Mark settled"
          question="How was this settled? This is kept as the record."
          initial={settling.resolution_note ?? ""}
          action="Mark settled"
          busy={update.isPending}
          error={failed}
          onSave={(note) => update.mutate({ id: settling.id, resolved: true, note })}
          onClose={() => setSettling(null)}
        />
      )}
      <TabHeader
        title="Refunds due"
        note={
          isLoading
            ? "Loading..."
            : error
              ? "Payments could not be loaded. Reload to try again."
              : `${open} to refund, of ${data?.length ?? 0}. Refund each in full from the Razorpay Dashboard; it then closes here by itself.`
        }
      />
      {failed && !settling && <p role="alert" className="text-body-sm text-error">{failed}</p>}
      {data && data.length === 0 && <Nothing>No payment to refund.</Nothing>}
      {data?.map((d) => (
        <article key={d.id} className={`${PANEL} grid grid-cols-1 gap-md p-md sm:p-lg md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-xl`}>
          <div className="flex min-w-0 flex-col items-start gap-sm">
            <Pill tone={d.resolved_at ? "plain" : "red"}>{d.resolved_at ? "Settled" : "To refund"}</Pill>
            <p className="font-display text-[32px] font-semibold leading-none tracking-[-0.03em] tabular text-on-surface">{amount(d.amount, d.currency)}</p>
            <p className="text-body-md text-on-surface">
              {d.reason === "indian_card"
                ? "Card issued in India paid in US dollars. Premium was not added."
                : "Paid twice for one order. Premium was added once."}
            </p>
            {(d.mode !== "live" || d.refunded_amount > 0) && (
              <p className="text-body-sm text-on-surface-variant">
                {d.mode !== "live" && "Test payment. "}
                {d.refunded_amount > 0 && `${amount(d.refunded_amount, d.currency)} refunded so far.`}
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-md">
            <dl className="flex flex-col gap-sm text-body-sm [&_dd]:select-all [&_dd]:break-all">
              <Fact label="Payment ID">{d.payment_id}</Fact>
              <Fact label="Order">{d.order_id}</Fact>
              <Fact label="Customer">{d.email ?? d.user_id}</Fact>
              <Fact label="Found">{when(d.detected_at)}</Fact>
              {d.resolved_at && <Fact label="Settled on">{when(d.resolved_at)}</Fact>}
            </dl>
            {d.resolution_note && <p className="whitespace-pre-wrap text-body-sm text-on-surface-variant [overflow-wrap:anywhere]">{d.resolution_note}</p>}
            <button
              onClick={() => {
                if (d.resolved_at) return update.mutate({ id: d.id, resolved: false, note: d.resolution_note });
                update.reset();
                setSettling(d);
              }}
              disabled={update.isPending}
              className={`${BTN_SECONDARY} ${BTN_SM} self-end`}
            >
              {d.resolved_at ? "Reopen" : "Mark settled"}
            </button>
          </div>
        </article>
      ))}
    </>
  );
}
