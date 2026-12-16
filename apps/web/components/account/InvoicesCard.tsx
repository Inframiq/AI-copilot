"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleNotch, DownloadSimple } from "@phosphor-icons/react";
import { apiClient, type BillingDocument } from "@/lib/api-client";
import { formatDate } from "@/lib/format-date";
import { Panel } from "@/components/ui/Page";
import { BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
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
    <div data-testid="invoices">
      <Panel flush title="Invoices">
        <ul className="divide-y divide-line">
          {data.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-sm px-md py-3 sm:px-lg">
              <div className="min-w-0">
                <p className="truncate text-label-md text-on-surface">
                  {doc.kind === "invoice" ? "Tax invoice" : "Credit note"} {doc.number}
                </p>
                <p className="text-caption font-normal tabular text-on-surface-variant">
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
                className={`${BTN_SECONDARY} ${BTN_SM}`}
              >
                {busy === doc.id ? <CircleNotch size={16} className="animate-spin" /> : <DownloadSimple size={16} />}
                PDF
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
