"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleNotch, DownloadSimple, Receipt } from "@phosphor-icons/react";
import { apiClient, type BillingDocument } from "@/lib/api-client";
import { formatDate } from "@/lib/format-date";
import { FOCUS_RING } from "@/lib/focus";
import { money } from "@/lib/pricing";

/**
 * The account's GST tax invoices and credit notes (one invoice per Premium
 * payment, a credit note per refund), each downloadable as a PDF. Hidden
 * until there is one.
 */
export function InvoicesCard() {
  const { data } = useQuery({ queryKey: ["invoices"], queryFn: apiClient.listInvoices, staleTime: 60_000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (!data?.length) return null;

  async function download(doc: BillingDocument) {
    setBusy(doc.id);
    setFailed(null);
    try {
      await apiClient.downloadInvoice(doc);
    } catch {
      setFailed(doc.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      data-testid="invoices"
      className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5"
    >
      <h2 className="text-headline-md text-on-surface font-semibold flex items-center gap-sm">
        <Receipt size={22} className="text-primary" />
        Invoices
      </h2>
      <ul className="flex flex-col divide-y divide-outline-variant/20 mt-sm">
        {data.map((doc) => (
          <li key={doc.id} className="flex items-center justify-between gap-sm py-sm">
            <div className="min-w-0">
              <p className="text-body-md text-on-surface font-medium truncate">
                {doc.kind === "invoice" ? "Tax invoice" : "Credit note"} {doc.number}
              </p>
              <p className="text-body-sm text-on-surface-variant">
                {formatDate(doc.issued_at)} · {doc.kind === "credit_note" ? "Refund of " : ""}₹{money(doc.total)}
              </p>
              {failed === doc.id && (
                <p role="alert" className="text-caption text-error">Could not download. Try again.</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => download(doc)}
              disabled={busy !== null}
              aria-label={`Download ${doc.kind === "invoice" ? "tax invoice" : "credit note"} ${doc.number}`}
              className={`shrink-0 inline-flex items-center gap-xs px-sm py-xs rounded-lg text-label-md font-semibold text-primary border border-outline-variant/40 hover:bg-surface-container-low transition-colors disabled:opacity-60 ${FOCUS_RING}`}
            >
              {busy === doc.id ? <CircleNotch size={16} className="animate-spin" /> : <DownloadSimple size={16} />}
              <span className="hidden sm:inline">PDF</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
