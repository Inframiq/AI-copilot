// @vitest-environment jsdom
// Admin, Coupons (the user, 2026-12-11): make a coupon with a name, code and
// a percentage or flat discount; edit, switch off or delete it; see who used
// it and how many.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CouponAdmin } from "@career-copilot/types";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return {
    ApiError: actual.ApiError,
    apiClient: {
      getCoupons: vi.fn(), createCoupon: vi.fn(), updateCoupon: vi.fn(), deleteCoupon: vi.fn(), getCouponUses: vi.fn(),
    },
  };
});

import { CouponsTab } from "@/components/admin/CouponsAdmin";
import { apiClient, ApiError } from "@/lib/api-client";

const COUPON: CouponAdmin = {
  id: "c1", name: "Launch offer", code: "LAUNCH20", discount_type: "percent", discount_value: 20, active: true,
  expires_on: "2026-12-31", expired: false, max_uses: 100, once_per_account: true, used: 3, refunded: 1,
  discount: 7980, created_at: "2026-12-11T00:00:00Z", updated_at: "2026-12-11T00:00:00Z",
};

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CouponsTab denied={<p>No access</p>} />
    </QueryClientProvider>,
  );
}

describe("CouponsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.getCoupons).mockResolvedValue([COUPON]);
  });

  it("lists each coupon with its discount, limits and uses", async () => {
    setup();
    const card = await screen.findByRole("article", { name: "Coupon LAUNCH20" });
    expect(within(card).getByText("Launch offer")).toBeInTheDocument();
    expect(within(card).getByText("Active")).toBeInTheDocument();
    expect(card).toHaveTextContent("20% off (₹79.80)");
    // ₹319.20 + 2% (₹6.38) + 18% GST (₹58.60) = ₹384.18
    expect(card).toHaveTextContent("customers pay ₹384.18");
    expect(card).toHaveTextContent("Used 3 of 100 (1 refunded)");
    expect(card).toHaveTextContent("Once per account");
    expect(card).toHaveTextContent("Works until 31 Dec 2026");
  });

  it("creates a flat coupon, with the price customers will pay shown first", async () => {
    vi.mocked(apiClient.createCoupon).mockResolvedValue(COUPON);
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "New coupon" }));
    const form = screen.getByRole("form", { name: "New coupon" });
    await userEvent.type(within(form).getByLabelText("Name"), "Diwali");
    await userEvent.type(within(form).getByLabelText("Code"), "diwali 100");
    await userEvent.selectOptions(within(form).getByLabelText("Discount type"), "flat");
    await userEvent.type(within(form).getByLabelText("Rupees off"), "100");
    await userEvent.type(within(form).getByLabelText("Max uses in all (optional)"), "50");
    // ₹299 + 2% (₹5.98) + 18% GST (₹54.90) = ₹359.88
    expect(form).toHaveTextContent("Customers pay ₹359.88 instead of ₹480.24");
    await userEvent.click(within(form).getByRole("button", { name: "Create coupon" }));
    expect(apiClient.createCoupon).toHaveBeenCalledWith({
      name: "Diwali", code: "DIWALI100", discount_type: "flat", discount_value: 10_000, active: true,
      expires_on: null, max_uses: 50, once_per_account: true,
    });
  });

  it("never offers to save a coupon that makes Premium free", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "New coupon" }));
    const form = screen.getByRole("form", { name: "New coupon" });
    await userEvent.type(within(form).getByLabelText("Name"), "Free");
    await userEvent.type(within(form).getByLabelText("Code"), "FREE");
    await userEvent.type(within(form).getByLabelText("Percent off"), "100");
    expect(form).toHaveTextContent("A percentage discount is a whole number from 1 to 99.");
    expect(within(form).getByRole("button", { name: "Create coupon" })).toBeDisabled();
  });

  it("says why the API refused a save", async () => {
    vi.mocked(apiClient.createCoupon).mockRejectedValue(
      new ApiError(409, "A coupon with this code already exists.", "A coupon with this code already exists."),
    );
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "New coupon" }));
    const form = screen.getByRole("form", { name: "New coupon" });
    await userEvent.type(within(form).getByLabelText("Name"), "Again");
    await userEvent.type(within(form).getByLabelText("Code"), "LAUNCH20");
    await userEvent.type(within(form).getByLabelText("Percent off"), "10");
    await userEvent.click(within(form).getByRole("button", { name: "Create coupon" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("A coupon with this code already exists.");
  });

  it("edits a coupon in place", async () => {
    vi.mocked(apiClient.updateCoupon).mockResolvedValue(COUPON);
    setup();
    const card = await screen.findByRole("article", { name: "Coupon LAUNCH20" });
    await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
    const form = screen.getByRole("form", { name: "Edit coupon LAUNCH20" });
    expect(form).toHaveTextContent("The 3 payments already made keep their discount.");
    const pct = within(form).getByLabelText("Percent off");
    await userEvent.clear(pct);
    await userEvent.type(pct, "25");
    await userEvent.clear(within(form).getByLabelText("Max uses in all (optional)"));
    await userEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    expect(apiClient.updateCoupon).toHaveBeenCalledWith("c1", expect.objectContaining({
      discount_value: 25, max_uses: null, expires_on: "2026-12-31", code: "LAUNCH20",
    }));
  });

  it("switches a coupon off, and deletes one after asking", async () => {
    vi.mocked(apiClient.updateCoupon).mockResolvedValue({ ...COUPON, active: false });
    vi.mocked(apiClient.deleteCoupon).mockResolvedValue();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    const card = await screen.findByRole("article", { name: "Coupon LAUNCH20" });
    await userEvent.click(within(card).getByRole("button", { name: "Switch off" }));
    expect(apiClient.updateCoupon).toHaveBeenCalledWith("c1", { active: false });
    await userEvent.click(within(card).getByRole("button", { name: "Delete" }));
    expect(confirm.mock.calls[0][0]).toMatch(/keep the code on their records and invoices/);
    expect(apiClient.deleteCoupon).toHaveBeenCalledWith("c1");
  });

  it("shows who used a coupon", async () => {
    vi.mocked(apiClient.getCouponUses).mockResolvedValue([
      {
        payment_id: "p1", user_id: "u1", email: "a@b.com", name: "Asha", paid_at: "2026-12-11T06:00:00Z",
        amount: 48047, discount: 9980, currency: "INR", refunded_amount: 0, mode: "live", order_id: "order_1", code: "LAUNCH20",
      },
    ]);
    setup();
    const card = await screen.findByRole("article", { name: "Coupon LAUNCH20" });
    await userEvent.click(within(card).getByRole("button", { name: "Who used it" }));
    expect(await within(card).findByText("a@b.com")).toBeInTheDocument();
    expect(card).toHaveTextContent("₹480.47");
    expect(apiClient.getCouponUses).toHaveBeenCalledWith("c1");
  });
});
