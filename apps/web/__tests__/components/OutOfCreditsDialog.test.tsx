// @vitest-environment jsdom
import { readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getSubscription: vi.fn(),
    getPlans: vi.fn(async () => ({
      plans: [
        { id: "free", name: "Free", price_usd: 0, price_inr: 0, period: null, credits: 50, refills: false, features: [] },
        { id: "premium", name: "Premium", price_usd: 6.99, price_inr: 499, was_usd: 11.99, was_inr: 799, period: "30 days", credits: 600, refills: false, features: [] },
      ],
    })),
  },
}));

import { OutOfCreditsDialog } from "../../components/plans/OutOfCreditsDialog";
import { clearCreditRefusal, reportCreditRefusal, useCreditsStore } from "../../stores/credits-store";
import { apiClient } from "../../lib/api-client";

const REFUSAL = "Out of credits: Tailoring a résumé costs 10 credits and you have 4.";

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OutOfCreditsDialog />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  cleanup();
  clearCreditRefusal();
  vi.mocked(apiClient.getSubscription).mockResolvedValue({ plan: "free", credits_remaining: 4 } as never);
});

describe("credit refusals", () => {
  it("reads the server's out-of-credits refusal", () => {
    reportCreditRefusal(REFUSAL);
    expect(useCreditsStore.getState().refusal).toEqual({ kind: "credits", action: "Tailoring a résumé", cost: 10, have: 4 });
  });

  it("reads a one-credit action too", () => {
    reportCreditRefusal("Out of credits: A rewrite costs 1 credit and you have 0.");
    expect(useCreditsStore.getState().refusal).toEqual({ kind: "credits", action: "A rewrite", cost: 1, have: 0 });
  });

  it("reads a plan that is no longer active", () => {
    reportCreditRefusal("Your subscription is not active.");
    expect(useCreditsStore.getState().refusal).toEqual({ kind: "inactive" });
  });

  it("reads an account paused for a payment dispute", () => {
    // The API's own words, read from its source, so the two can't drift.
    const api = readFileSync(join(__dirname, "../../../api/app/core/credits.py"), "utf8");
    const detail = api.match(/^PAUSED_DETAIL = "(.+)"$/m)?.[1];
    expect(detail).toBeTruthy();
    reportCreditRefusal(detail);
    expect(useCreditsStore.getState().refusal).toEqual({ kind: "paused" });
  });

  it("leaves any other 402 to the page that asked", () => {
    reportCreditRefusal("Payment required for something else.");
    reportCreditRefusal({ code: "something_else" });
    expect(useCreditsStore.getState().refusal).toBeNull();
  });
});

describe("OutOfCreditsDialog", () => {
  it("explains a dispute pause and offers support, not Premium", async () => {
    reportCreditRefusal("Paid features are paused while a payment dispute on this account is open.");
    renderDialog();
    const dialog = await screen.findByRole("dialog", { name: "A payment dispute is open" });
    expect(dialog).toHaveTextContent("paid features are paused until it is resolved");
    expect(dialog.querySelector('a[href="mailto:support@inframiq.com"]')).not.toBeNull();
    expect(dialog).not.toHaveTextContent(/Upgrade|Renew/);
  });

  it("shows nothing until a refusal arrives", () => {
    renderDialog();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says what was refused and offers Premium to a free account", async () => {
    reportCreditRefusal(REFUSAL);
    renderDialog();

    const dialog = await screen.findByRole("dialog", { name: "Not enough credits for this" });
    expect(dialog).toHaveTextContent("Tailoring a résumé");
    expect(dialog).toHaveTextContent("10 credits");
    expect(dialog).toHaveTextContent("You have 4");
    expect(dialog).toHaveTextContent("Nothing was charged");
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "Premium · Launch offer: Was ₹499 ₹399 + GST and fees, for 30 days")).toBeInTheDocument();
    expect(await screen.findByText(/Adds 600 credits to your balance for 30 days/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upgrade to Premium/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Renew/ })).toBeNull();
  });

  it("on Premium, offers to renew — with when the credits would come back anyway", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue({
      plan: "premium", status: "active", credits_remaining: 4, credits_allotment: 600, renews: true,
      current_period_end: "2026-11-12T00:00:00Z",
    } as never);
    reportCreditRefusal(REFUSAL);
    renderDialog();

    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "Renew Premium · Launch offer: Was ₹499 ₹399 + GST and fees, for 30 days")).toBeInTheDocument();
    expect(screen.getByText(/Adds 600 credits to the ones left and 30 more days of Premium \(credits otherwise refill on/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Renew Premium/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Upgrade/ })).toBeNull();
  });

  it("on paid Premium, says when the current period ends instead of a refill", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue({
      plan: "premium", status: "active", credits_remaining: 4, credits_allotment: 600, renews: false, paid: true,
      current_period_end: "2026-11-12T00:00:00Z",
    } as never);
    reportCreditRefusal(REFUSAL);
    renderDialog();

    expect(await screen.findByText(/Adds 600 credits to the ones left and 30 more days of Premium \(it now ends on/)).toBeInTheDocument();
    expect(screen.queryByText(/refill/)).toBeNull();
  });

  it("when Premium has ended, says so and offers to renew", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue({
      plan: "premium", status: "expired", credits_remaining: 0, renews: false, current_period_end: null,
    } as never);
    reportCreditRefusal("Your subscription is not active.");
    renderDialog();

    const dialog = await screen.findByRole("dialog", { name: "Your plan has ended" });
    expect(dialog).toHaveTextContent("Nothing was charged");
    expect(await screen.findByText("Premium has ended")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Renew Premium/ })).toBeInTheDocument();
  });

  it("closes with Not now, the X or Escape", async () => {
    for (const close of [
      () => fireEvent.click(screen.getByRole("button", { name: "Not now" })),
      () => fireEvent.click(screen.getByRole("button", { name: "Close" })),
      () => fireEvent.keyDown(window, { key: "Escape" }),
    ]) {
      reportCreditRefusal(REFUSAL);
      renderDialog();
      await screen.findByRole("dialog");
      close();
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(useCreditsStore.getState().refusal).toBeNull();
      cleanup();
    }
  });
});
