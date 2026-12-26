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
      listInvoices: vi.fn(), downloadInvoice: vi.fn(), quoteCoupon: vi.fn(),
    },
  };
});
vi.mock("@/lib/razorpay-checkout", () => ({ openCheckout: vi.fn() }));

// Where the buyer is (lib/premium-price): Andhra Pradesh, in rupees, unless
// a test says otherwise.
const RUPEES = { currency: "INR" as const, was_base: 79900, list_base: 49900, discount: 0, base: 49900, fee: 998, gst: 9162, total: 60060 };
const DOLLARS = {
  currency: "USD" as const, dollars_open: true, was_base: 1199, list_base: 699, discount: 0, base: 699, fee: 21, gst: 0, total: 720,
};
const IN_AP = { country: "IN", state: "37", token: "tok-in" };
const located = vi.hoisted(() => ({ value: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/premium-price", () => ({
  usePremiumPrice: () => located.value,
  fetchRegion: vi.fn(async () => (located.value as { region: unknown }).region),
  premiumPriceQuery: { queryKey: ["premium-price"] },
}));
const at = (price: typeof RUPEES | typeof DOLLARS, region: { country: string | null; state: string | null; token: string | null }) => {
  located.value = { price, region, dollars: price.currency === "USD", ready: true };
};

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
/** The fee and tax lines sit behind "Price details" (the user, 2026-12-20). */
const openDetails = () => userEvent.click(screen.getByRole("button", { name: "Price details" }));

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
    at(RUPEES, IN_AP);
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue(ORDER);
    vi.mocked(openCheckout).mockImplementation(async (o) => { checkout = o; });
  });

  it("shows the total and what makes it up", async () => {
    setup();
    expect(screen.getByRole("button", { name: "Pay ₹600.60" })).toBeInTheDocument();
    // The total's parts in one line; each fee and tax one tap away.
    expect(screen.getByText("₹499 + ₹9.98 processing fee + ₹91.62 GST")).toBeInTheDocument();
    expect(screen.getByText("Launch offer · 37% off")).toBeInTheDocument();
    expect(screen.queryByText("CGST (9%)")).not.toBeInTheDocument();
    await openDetails();
    // The price with the struck one before it (the user, 2026-12-19).
    expect(screen.getByText("Premium, 30 days").closest("div")?.querySelector("dd")?.textContent).toBe("Was ₹799, now ₹499");
    expect(screen.getAllByText("Launch offer · 37% off")).toHaveLength(2);
    expect(screen.getByText("₹9.98")).toBeInTheDocument();
    // Andhra Pradesh: CGST and SGST, half each.
    expect(screen.getByText("CGST (9%)")).toBeInTheDocument();
    expect(screen.getByText("SGST (9%)")).toBeInTheDocument();
    expect(screen.getAllByText("₹45.81")).toHaveLength(2);
    expect(screen.queryByText("IGST (18%)")).not.toBeInTheDocument();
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
    const help = screen.getByRole("dialog").querySelector("#checkout-help") as HTMLElement;
    expect(help).toHaveTextContent("1000 credits added");
    expect(help).toHaveTextContent("30 days");
    expect(help).toHaveTextContent("No automatic renewal");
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
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({ region_token: "tok-in", state_code: "37" });
  });

  it("puts a business's GSTIN on the order, and holds Pay until it checks out", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: /Add GST details for a business/ }));
    const pay = screen.getByRole("button", { name: "Pay ₹600.60" });
    // Pasted: typed key by key, these ran out of time on a busy machine.
    await userEvent.click(screen.getByLabelText("GSTIN"));
    await userEvent.paste("29aagcb7383j1za");  // wrong check character
    await userEvent.click(screen.getByLabelText("Business name"));
    await userEvent.paste("  Acme   Talent ");
    expect(pay).toBeDisabled();
    expect(screen.getByText("Enter a valid 15-character GSTIN.")).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("GSTIN"));
    await userEvent.click(screen.getByLabelText("GSTIN"));
    await userEvent.paste("29aagcb7383j1z4");
    expect(pay).toBeEnabled();
    await userEvent.click(pay);
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({
      business_gstin: "29AAGCB7383J1Z4", business_name: "Acme Talent", region_token: "tok-in", state_code: "37",
    });
  });

  // ── coupons (the user, 2026-12-11) ──
  const QUOTE = { code: "LAUNCH20", list_base: 49900, discount: 9980, base: 39920, fee: 798, gst: 7329, total: 48047 };

  async function applyCode(code = "launch20") {
    await userEvent.click(screen.getByRole("button", { name: "Have a coupon code?" }));
    await userEvent.type(screen.getByLabelText("Coupon code"), code);
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
  }

  it("a coupon the API accepts lowers the total, with the discount on its own line", async () => {
    vi.mocked(apiClient.quoteCoupon).mockResolvedValue(QUOTE);
    setup();
    await applyCode();
    expect(apiClient.quoteCoupon).toHaveBeenCalledWith("LAUNCH20", "tok-in");
    expect(await screen.findByText("₹499 - ₹99.80 coupon + ₹7.98 processing fee + ₹73.29 GST")).toBeInTheDocument();
    await openDetails();
    expect(screen.getByText("Coupon LAUNCH20")).toBeInTheDocument();
    expect(screen.getByText("-₹99.80")).toBeInTheDocument();
    expect(screen.getByText("₹7.98")).toBeInTheDocument();
    // GST on the lowered price, split in Andhra Pradesh.
    expect(screen.getByText("₹36.64")).toBeInTheDocument();
    expect(screen.getByText("₹36.65")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay ₹480.47" })).toBeInTheDocument();
  });

  it("pays with the coupon only at the price shown", async () => {
    vi.mocked(apiClient.quoteCoupon).mockResolvedValue(QUOTE);
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue({ ...ORDER, amount: 48047, discount: 9980, coupon_code: "LAUNCH20" });
    setup();
    await applyCode();
    await userEvent.click(await screen.findByRole("button", { name: "Pay ₹480.47" }));
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({ coupon_code: "LAUNCH20", region_token: "tok-in", state_code: "37" });
    expect(checkout).toMatchObject({ amount: 48047 });
  });

  it("never opens Checkout if the order's price is not the one shown", async () => {
    vi.mocked(apiClient.quoteCoupon).mockResolvedValue(QUOTE);
    setup();  // the order comes back at the full price: the coupon changed
    await applyCode();
    await userEvent.click(await screen.findByRole("button", { name: "Pay ₹480.47" }));
    expect(openCheckout).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(/price changed/i);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("Coupon LAUNCH20")).toBeNull();
  });

  it("says why a coupon can't be used, and the price stays", async () => {
    vi.mocked(apiClient.quoteCoupon).mockRejectedValue(
      new ApiError(422, "This coupon has expired.", "This coupon has expired."),
    );
    setup();
    await applyCode("OLD10");
    expect(await screen.findByRole("alert")).toHaveTextContent("This coupon has expired.");
    expect(screen.getByRole("button", { name: "Pay ₹600.60" })).toBeInTheDocument();
  });

  it("a removed coupon is not sent", async () => {
    vi.mocked(apiClient.quoteCoupon).mockResolvedValue(QUOTE);
    setup();
    await applyCode();
    await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({ region_token: "tok-in", state_code: "37" });
  });

  it("sends the coupon and the business details together", async () => {
    vi.mocked(apiClient.quoteCoupon).mockResolvedValue(QUOTE);
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue({ ...ORDER, amount: 48047 });
    setup();
    await applyCode();
    await userEvent.click(screen.getByRole("button", { name: /Add GST details for a business/ }));
    await userEvent.type(screen.getByLabelText("GSTIN"), "29aagcb7383j1z4");
    await userEvent.type(screen.getByLabelText("Business name"), "Acme");
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹480.47" }));
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({
      business_gstin: "29AAGCB7383J1Z4", business_name: "Acme", coupon_code: "LAUNCH20", region_token: "tok-in", state_code: "37",
    });
  });

  // ── where the buyer is (the user, 2026-12-18) ──
  it("another state pays IGST, and the state chosen goes on the order", async () => {
    setup();
    await userEvent.selectOptions(screen.getByLabelText(/^State/), "36");
    await openDetails();
    expect(screen.getByText("IGST (18%)")).toBeInTheDocument();
    expect(screen.getByText("₹91.62")).toBeInTheDocument();
    expect(screen.queryByText("CGST (9%)")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({ region_token: "tok-in", state_code: "36" });
  });

  it("holds Pay until a state is chosen when the location doesn't name one", async () => {
    at(RUPEES, { country: null, state: null, token: null });
    setup();
    const pay = screen.getByRole("button", { name: "Pay ₹600.60" });
    expect(pay).toBeDisabled();
    await openDetails();
    expect(screen.getByText("GST (18%)")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/^State/), "37");
    expect(pay).toBeEnabled();
    await userEvent.click(pay);
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({ state_code: "37" });
  });

  it("a business's GSTIN sets the tax state, so no state is asked", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: /Add GST details for a business/ }));
    await userEvent.type(screen.getByLabelText("GSTIN"), "29aagcb7383j1z4");
    expect(screen.queryByLabelText(/^State/)).not.toBeInTheDocument();
    await openDetails();
    expect(screen.getByText("IGST (18%)")).toBeInTheDocument();
  });

  it("outside India: US dollars, no GST, no state and no business GST details", async () => {
    at(DOLLARS, { country: "US", state: null, token: "tok-us" });
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue({ ...ORDER, amount: 720, currency: "USD" });
    setup();
    expect(screen.getByText("US$6.99 + US$0.21 processing fee")).toBeInTheDocument();
    await openDetails();
    // The price with the struck one before it (the user, 2026-12-19).
    expect(screen.getByText("Premium, 30 days").closest("div")?.querySelector("dd")?.textContent).toBe("Was US$11.99, now US$6.99");
    expect(screen.getAllByText("Launch offer · 41% off")).toHaveLength(2);
    expect(screen.getByText("International processing (3%)")).toBeInTheDocument();
    expect(screen.getByText("US$0.21")).toBeInTheDocument();
    expect(screen.queryByText(/GST \(|CGST|IGST/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^State/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add GST details/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Paid in US dollars through Razorpay, with a card issued outside India/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pay US$7.20" }));
    expect(apiClient.createPremiumOrder).toHaveBeenCalledWith({ region_token: "tok-us" });
    expect(checkout).toMatchObject({ amount: 720, currency: "USD" });
  });

  it("never opens Checkout in a currency other than the one shown", async () => {
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue({ ...ORDER, amount: 60060, currency: "USD" });
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹600.60" }));
    expect(openCheckout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/price changed/i);
  });

  it("a card issued in India on a dollar order says to pay in rupees, and adds nothing", async () => {
    at(DOLLARS, { country: "US", state: null, token: "tok-us" });
    vi.mocked(apiClient.createPremiumOrder).mockResolvedValue({ ...ORDER, amount: 720, currency: "USD" });
    vi.mocked(apiClient.verifyPremiumPayment).mockResolvedValue({ status: "indian_card", subscription: free as never });
    const { onPaid } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Pay US$7.20" }));
    await act(async () => { checkout.onSuccess(SUCCESS); });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Cards issued in India pay in Indian rupees/);
    expect(apiClient.getPremiumOrder).not.toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
    expect(screen.queryByText("Premium is active")).not.toBeInTheDocument();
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
