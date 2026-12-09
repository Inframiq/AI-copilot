// @vitest-environment jsdom
// A payment nobody reported (tab closed on the bank's page) is finished
// when the app opens: the API checks with Razorpay, and the balance shows
// it at once.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { StrictMode } from "react";
import { render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", () => ({ apiClient: { reconcilePayments: vi.fn() } }));

import { PaymentReconciler, resetPaymentReconciler } from "../../components/plans/PaymentReconciler";
import { apiClient } from "../../lib/api-client";

const premium = {
  plan: "premium", status: "active", credits_remaining: 650, credits_allotment: 650,
  current_period_end: "2027-01-08T00:00:00Z", renews: false, paid: true, costs: {},
};

function mount(qc = new QueryClient()) {
  render(
    <StrictMode>
      <QueryClientProvider client={qc}>
        <PaymentReconciler />
      </QueryClientProvider>
    </StrictMode>,
  );
  return qc;
}

describe("PaymentReconciler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPaymentReconciler();
  });

  it("asks once per page load, even when the shell mounts twice", async () => {
    vi.mocked(apiClient.reconcilePayments).mockResolvedValue({ granted: false, subscription: null });
    mount();
    mount();
    await waitFor(() => expect(apiClient.reconcilePayments).toHaveBeenCalledTimes(1));
  });

  it("shows Premium the moment an unreported payment is added", async () => {
    vi.mocked(apiClient.reconcilePayments).mockResolvedValue({ granted: true, subscription: premium as never });
    const qc = new QueryClient();
    qc.setQueryData(["subscription"], { plan: "free", credits_remaining: 50 });
    mount(qc);
    await waitFor(() => expect(qc.getQueryData(["subscription"])).toMatchObject({ plan: "premium", credits_remaining: 650 }));
  });

  it("changes nothing when nothing was added, and stays quiet on an error", async () => {
    vi.mocked(apiClient.reconcilePayments).mockRejectedValue(new Error("offline"));
    const qc = new QueryClient();
    qc.setQueryData(["subscription"], { plan: "free", credits_remaining: 50 });
    mount(qc);
    await waitFor(() => expect(apiClient.reconcilePayments).toHaveBeenCalledOnce());
    expect(qc.getQueryData(["subscription"])).toEqual({ plan: "free", credits_remaining: 50 });
  });
});
