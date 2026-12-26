"use client";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

// Once per page load, not per mount: the app shell can mount twice
// (development's StrictMode, a remount after sign-in).
let asked = false;

/**
 * Finishes a Premium payment nobody reported: the tab was closed on the
 * bank's page, or the UPI app never came back to the browser, and Razorpay's
 * webhook has not arrived. Asks the API once when the app opens; when it
 * added Premium, the balance everywhere shows it. Renders nothing, and a
 * failure is silent: the webhook and the next visit try again.
 */
export function PaymentReconciler() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (asked) return;
    asked = true;
    apiClient
      .reconcilePayments()
      .then((result) => {
        if (!result.granted || !result.subscription) return;
        queryClient.setQueryData(["subscription"], result.subscription);
        void queryClient.invalidateQueries({ queryKey: ["subscription"] });
        void queryClient.invalidateQueries({ queryKey: ["invoices"] });
        // Empty without Premium: sets made before open again.
        void queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
      })
      .catch(() => {});
  }, [queryClient]);

  return null;
}

/** For tests: forget that this page load already asked. */
export function resetPaymentReconciler(): void {
  asked = false;
}
