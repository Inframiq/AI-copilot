// @vitest-environment jsdom
// Premium checkout: Premium shows as added only when the API says the
// payment was verified and captured - never from Checkout's handler alone.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return {
    ApiError: actual.ApiError,
    apiClient: {
      createPremiumOrder: vi.fn(), verifyPremiumPayment: vi.fn(), getPremiumOrder: vi.fn(),
      listInvoices: vi.fn(), downloadInvoice: vi.fn(),
    },
  };
});
vi.mock("@/lib/razorpay-checkout", () => ({ openCheckout: vi.fn() }));

import { CheckoutSheet } from "../../components/plans/CheckoutSheet";
import { apiClient, ApiError } from "../../lib/api-client";
import { openCheckout, type OpenCheckout } from "../../lib/razorpay-checkout";

const ORDER = {
  key_id: "rzp_test_abc", order_id: "order_Test000001", amount: 60060, currency: "INR",
  name: "KripaX", description: "Premium", email: "a@b.com",
};
const SUCCESS = {
  razorpay_order_id: "order_Test000001", razorpay_payment_id: "pay_Test000001", razorpay_signature: "f".repeat(64),
};
const premium = (end = "2027-01-07T00:00:00Z") => ({
  plan: "premium", status: "active", credits_remaining: 600, credits_allotment: 600,
  current_period_end: end, renews: false, paid: true, costs: {},
});
const free = { plan: "free", status: "active", credits_remaining: 50, credits_allotment: 50, current_period_end: null, renews: false, costs: {} };

let checkout: OpenCheckout;
function setup(props: Partial<Parameters<typeof CheckoutSheet>[0]> = {}) {
  const qc = new QueryClient();
  const onClose = vi.fn();
  const onPaid = vi.fn();
  // StrictMode at the root mounts twice, as development does: a confirmed
  // payment once hung on "Confirming" after the remount. (Nested inside
  // the provider, React didn't remount.)
  render(
    <StrictMode>
      <QueryClientProvider client={qc}>
        <CheckoutSheet onClose={onClose} onPaid={onPaid} {...props} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return { qc, onClose, onPaid };
}

describe("CheckoutSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue(ORDER);
    vi.mocked(openCheckout).mockImplementation(async (o) => { checkout = o; });
  });

  it("shows the all-in price and what makes it up", () => {
    setup();
    expect(screen.getByRole("button", { name: "Pay ₹600.60" })).toBeInTheDocument();
    expect(screen.getByText("₹499")).toBeInTheDocument();
    expect(screen.getByText("₹9.98")).toBeInTheDocument();
    expect(screen.getByText("₹91.62")).toBeInTheDocument();
    expect(screen.getByText(/no automatic renewal/i)).toBeInTheDocument();
  });

  it("opens Checkout for the server's order, at the server's amount", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    expect(openCheckout).toHaveBeenCalledOnce();
    expect(checkout).toMatchObject({ key: "rzp_test_abc", orderId: "order_Test000001", amount: 60060, currency: "INR" });
  });

  it("says Premium is active only after the API confirms it", async () => {
    const { qc, onPaid } = setup();
    vi.mocked(apiClient.verifyPremiumPayment).mockResolvedValue({ status: "paid", subscription: premium() as never });
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    await act(async () => { await checkout.onSuccess(SUCCESS); });
    expect(apiClient.verifyPremiumPayment).toHaveBeenCalledWith(SUCCESS);
    expect(await screen.findByText("Premium is active")).toBeInTheDocument();
    // The balance the API returned, not a number the browser worked out.
    expect(screen.getByText("Credits now").nextElementSibling).toHaveTextContent("600");
    expect(onPaid).toHaveBeenCalledOnce();
    expect(qc.getQueryData(["subscription"])).toMatchObject({ plan: "premium" });
  });

  it("a signature the API refuses never shows Premium", async () => {
    const { onPaid } = setup();
    vi.mocked(apiClient.verifyPremiumPayment).mockRejectedValue(new ApiError(400, "bad", "bad"));
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    await act(async () => { await checkout.onSuccess(SUCCESS); });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be verified/i);
    expect(screen.queryByText("Premium is active")).toBeNull();
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("a payment not yet captured is polled, not assumed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setup();
      vi.mocked(apiClient.verifyPremiumPayment).mockResolvedValue({ status: "created", subscription: free as never });
      vi.mocked(apiClient.getPremiumOrder)
        .mockResolvedValueOnce({ status: "created", subscription: free as never })
        .mockResolvedValue({ status: "paid", subscription: premium() as never });
      await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
      const done = act(async () => { await checkout.onSuccess(SUCCESS); });
      expect(screen.queryByText("Premium is active")).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
      await done;
      expect(apiClient.getPremiumOrder).toHaveBeenCalledWith("order_Test000001");
      expect(screen.getByText("Premium is active")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a failed payment says so when Checkout closes, and can be tried again", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    act(() => {
      checkout.onFailure({ error: { description: "Payment declined by bank" } });
      checkout.onDismiss();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Payment declined by bank");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(apiClient.verifyPremiumPayment).not.toHaveBeenCalled();
  });

  it("closing Checkout without paying returns to the price", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    act(() => checkout.onDismiss());
    expect(screen.getByRole("button", { name: "Pay ₹600.60" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an order the API won't make never opens Checkout", async () => {
    vi.mocked(apiClient.createPremiumOrder).mockRejectedValue(new ApiError(503, "Payments are not available right now.", ""));
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Payments are not available right now.");
    expect(openCheckout).not.toHaveBeenCalled();
  });

  it("says Premium adds its credits to the balance", () => {
    setup();
    expect(screen.getByText(/Adds 600 credits to your balance, for 30 days/)).toBeInTheDocument();
    expect(screen.getByText(/Credits already on the account are kept/)).toBeInTheDocument();
  });

  it("renewing says the credits left are kept and the end date moves", () => {
    setup({ mode: "renew" });
    expect(screen.getByRole("heading", { name: "Renew Premium" })).toBeInTheDocument();
    expect(screen.getByText(/keeps the credits left and adds 30 days to the end date/)).toBeInTheDocument();
  });

  it("sends no business details unless both are given", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith(undefined);
  });

  it("puts a business's GSTIN on the order, and holds Pay until it checks out", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: /Add GST details for a business/ }));
    const pay = screen.getByRole("button", { name: "Pay ₹600.60" });
    await userEvent.type(screen.getByLabelText("GSTIN"), "29aagcb7383j1za");  // wrong check character
    await userEvent.type(screen.getByLabelText("Business name"), "  Acme   Talent ");
    expect(pay).toBeDisabled();
    expect(screen.getByText("Enter a valid 15-character GSTIN.")).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("GSTIN"));
    await userEvent.type(screen.getByLabelText("GSTIN"), "29aagcb7383j1z4");
    expect(pay).toBeEnabled();
    await userEvent.click(pay);
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({
      business_gstin: "29AAGCB7383J1Z4", business_name: "Acme Talent",
    });
  });

  it("downloads this payment's tax invoice from the confirmation", async () => {
    setup();
    vi.mocked(apiClient.verifyPremiumPayment).mockResolvedValue({ status: "paid", subscription: premium() as never });
    const doc = {
      id: "inv-1", kind: "invoice" as const, number: "KX/26-27/00001", refers_to: null,
      issued_at: "2026-12-08T10:00:00Z", total: 60060, currency: "INR", order_id: "order_Test000001",
    };
    vi.mocked(apiClient.listInvoices).mockResolvedValue([
      { ...doc, id: "other", order_id: "order_Other00001" },
      doc,
    ]);
    vi.mocked(apiClient.downloadInvoice).mockResolvedValue();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    await act(async () => { await checkout.onSuccess(SUCCESS); });
    await userEvent.click(await screen.findByRole("button", { name: /Download tax invoice/ }));
    expect(apiClient.downloadInvoice).toHaveBeenCalledWith(doc);
  });
});
