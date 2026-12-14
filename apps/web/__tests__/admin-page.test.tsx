// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const leaveMock = vi.fn();
const support = vi.hoisted(() => ({
  getSupportRequestsAdmin: vi.fn().mockResolvedValue([]),
  updateSupportRequest: vi.fn().mockResolvedValue({}),
  getDuplicatePayments: vi.fn().mockResolvedValue([]),
  updateDuplicatePayment: vi.fn(),
  checkAdminAccess: vi.fn().mockResolvedValue(true),
  getAdminUsers: vi.fn().mockResolvedValue([]),
  extendUserPremium: vi.fn(),
  getAnalyticsAdmin: vi.fn().mockResolvedValue({ days: 30, since: null, actions: [], by_day: [] }),
}));
const signOutMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getFeedback: vi.fn().mockResolvedValue([]),
    getDeletionRequests: vi.fn().mockResolvedValue([]),
    updateUserPlan: vi.fn(),
    refreshUserCredits: vi.fn(),
    updateDeletionRequest: vi.fn(),
    ...support,
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));
vi.mock("@/lib/supabase", () => ({
  signOutHere: () => signOutMock(),
  leaveSignedOut: () => leaveMock(),
}));

import AdminPage from "../app/admin/page";

describe("Admin page", () => {
  // Admin-only accounts are kept off every other page, the Account page
  // included, so the admin page has to offer its own way out.
  it("signs out and leaves with a full page load", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );

    await userEvent.click(await screen.findByRole("button", { name: /sign out/i }));

    await waitFor(() => expect(leaveMock).toHaveBeenCalledTimes(1));
    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(signOutMock.mock.invocationCallOrder[0]).toBeLessThan(leaveMock.mock.invocationCallOrder[0]);
  });

  describe("extending Premium", () => {
    const ends = "2099-01-10T06:30:00.123456+00:00";
    const buyer = {
      id: "u1", email: "buyer@example.com", name: "Buyer", created_at: null, last_sign_in_at: null, plan: "premium",
      status: "active", credits_remaining: 300, credits_allotment: 550, current_period_end: ends, paid: true,
    };
    const open = async (users: object[]) => {
      support.extendUserPremium.mockReset();
      support.getAdminUsers.mockResolvedValue(users);
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <AdminPage />
        </QueryClientProvider>
      );
      await screen.findByText("buyer@example.com");
    };

    it("adds the days to the end date on screen and shows the new one", async () => {
      await open([buyer]);
      support.extendUserPremium.mockResolvedValue({ ...buyer, current_period_end: "2099-01-13T06:30:00.123456+00:00" });
      expect(screen.getByText("Ends 10 Jan 2099")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Extend" }));
      const days = await screen.findByLabelText("Days to add");
      await userEvent.clear(days);
      await userEvent.type(days, "3");
      expect(screen.getByTestId("new-end")).toHaveTextContent("13 Jan 2099");
      await userEvent.click(screen.getByRole("button", { name: "Add 3 days" }));
      expect(support.extendUserPremium).toHaveBeenCalledExactlyOnceWith("u1", 3, ends);
      expect(await screen.findByText("Ends 13 Jan 2099")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it.each(["", "0", "31", "-2", "1.5"])("doesn't send %j days", async (typed) => {
      await open([buyer]);
      await userEvent.click(screen.getByRole("button", { name: "Extend" }));
      const days = await screen.findByLabelText("Days to add");
      await userEvent.clear(days);
      if (typed) await userEvent.type(days, typed.slice(0, 2) === "1." ? "1." : typed);
      expect(screen.getByText("Enter a whole number from 1 to 30.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add days" })).toBeDisabled();
      await userEvent.type(days, "{Enter}");
      expect(support.extendUserPremium).not.toHaveBeenCalled();
    });

    it("says why it was refused and loads the date as it is now", async () => {
      await open([buyer]);
      support.extendUserPremium.mockRejectedValue(new Error("The end date changed since this page loaded."));
      support.getAdminUsers.mockResolvedValue([{ ...buyer, current_period_end: "2099-01-12T06:30:00+00:00" }]);
      await userEvent.click(screen.getByRole("button", { name: "Extend" }));
      await userEvent.click(await screen.findByRole("button", { name: "Add 1 day" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("The end date changed");
      await waitFor(() => expect(screen.getByTestId("new-end")).toHaveTextContent("13 Jan 2099"));
    });

    it("is offered only for a paid period that is still running", async () => {
      await open([
        { ...buyer, paid: false },
        { ...buyer, id: "u2", email: "ended@example.com", current_period_end: "2020-01-01T00:00:00Z" },
        { ...buyer, id: "u3", email: "free@example.com", plan: "free", paid: false, current_period_end: null },
      ]);
      expect(screen.queryByRole("button", { name: "Extend" })).toBeNull();
    });
  });

  it("says who paid, and finds users by name or email", async () => {
    const person = { created_at: null, last_sign_in_at: null, status: "active", credits_remaining: 1, credits_allotment: 1 };
    support.getAdminUsers.mockResolvedValue([
      { ...person, id: "a", name: "Asha Rao", email: "asha@example.com", plan: "premium", paid: true, current_period_end: "2099-01-10T06:30:00Z" },
      { ...person, id: "b", name: "Daniel Osei", email: "dan@example.com", plan: "premium", paid: false, current_period_end: "2099-01-10T06:30:00Z" },
      { ...person, id: "c", name: null, email: "Mei@Example.com", plan: "free", paid: false, current_period_end: null },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    const row = async (email: string) => (await screen.findByText(email)).closest("tr")!;
    expect(await row("asha@example.com")).toHaveTextContent("Paid");
    expect(await row("dan@example.com")).toHaveTextContent("Premium (by hand)");
    expect(await row("dan@example.com")).not.toHaveTextContent("Paid");
    expect(await row("Mei@Example.com")).toHaveTextContent("Free");

    const box = screen.getByRole("searchbox", { name: "Search users" });
    await userEvent.type(box, " OSEI ");
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 users");
    expect(screen.queryByText("asha@example.com")).toBeNull();
    expect(screen.getByText("dan@example.com")).toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, "mei@");
    expect(screen.getByText("Mei@Example.com")).toBeInTheDocument();
    await userEvent.type(box, "zzz");
    expect(screen.getByText("No user matches this search.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    await userEvent.clear(box);
    expect(screen.getByRole("status")).toHaveTextContent("3 users");
    expect(screen.getAllByRole("row")).toHaveLength(4);
  });

  it("counts AI results per action, with failed runs apart, over the period picked", async () => {
    support.getAnalyticsAdmin.mockImplementation(async (days: number) => ({
      days,
      since: "2026-12-09",
      actions: days === 1
        ? [{ action: "tailor", delivered: 2, failed: 1 }]
        : [
            { action: "tailor", delivered: 14, failed: 1 },
            { action: "cover_letter", delivered: 3, failed: 0 },
            { action: "analyze", delivered: 20, failed: 2 },
            { action: "parse_resume", delivered: 9, failed: 1, cost_usd: 0.0291, priced: 8 },
          ],
      by_day: [
        { day: "2026-12-10", action: "tailor", delivered: 2, failed: 1 },
        { day: "2026-12-10", action: "analyze", delivered: 5, failed: 0 },
        { day: "2026-12-09", action: "tailor", delivered: 12, failed: 0 },
      ],
    }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await userEvent.click(await screen.findByRole("button", { name: "Analytics" }));
    expect(await screen.findByText("46")).toBeTruthy(); // all AI results delivered
    // Parsing alone shows its money, and says when some runs predate costs.
    expect(screen.getByTestId("parse-cost").textContent).toBe("$0.0291 spent");
    expect(screen.getByText("1 failed · 2 before costs were recorded")).toBeTruthy();
    expect(screen.getAllByTestId("parse-cost")).toHaveLength(1);
    expect(support.getAnalyticsAdmin).toHaveBeenLastCalledWith(30);
    const tailored = screen.getAllByText("Résumés tailored")[0].parentElement!;
    expect(tailored.textContent).toContain("14");
    expect(tailored.textContent).toContain("1 failed");
    // Every action has a row, used or not.
    expect(screen.getByText("Notes tidied")).toBeTruthy();
    expect(screen.getByText("Counted from 9 Dec 2026. Days in India time.")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(support.getAnalyticsAdmin).toHaveBeenLastCalledWith(1));
    await waitFor(() => expect(screen.getAllByText("Résumés tailored")[0].parentElement!.textContent).toContain("2"));
  });

  it("warns about a customer charged twice from any tab, with the payment to refund", async () => {
    support.getDuplicatePayments.mockResolvedValue([
      {
        id: "d1", user_id: "u1", email: "buyer@example.com", order_id: "order_Abc123456", payment_id: "pay_Late000001",
        amount: 60060, currency: "INR", mode: "live", detected_at: "2026-12-09T10:00:00Z", refunded_amount: 0,
        resolved_at: null, resolution_note: null,
      },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("1 customer was charged twice for one order.");
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(screen.getByText("pay_Late000001")).toBeInTheDocument();
    expect(screen.getByText("₹600.60")).toBeInTheDocument();
    expect(screen.getByText("buyer@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull(); // the tab itself is open
  });

  it("replies to a support request", async () => {
    support.getDuplicatePayments.mockResolvedValue([]);
    support.getSupportRequestsAdmin.mockResolvedValue([
      {
        id: "s1", user_id: "u1", email: "buyer@example.com", category: "payment",
        message: "Paid twice?", page: "/plans", status: "open", reply: null, replied_at: null,
        created_at: "2026-12-09T10:00:00Z",
        account: { plan: "premium", status: "active", credits_remaining: 650, current_period_end: null },
        payments: [],
      },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await userEvent.click(await screen.findByRole("button", { name: /^Support/ }));
    expect(screen.getByText("Paid twice?")).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Send reply" });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText("The customer reads this in the app."), "Refunded today.");
    await userEvent.click(send);
    await waitFor(() => expect(support.updateSupportRequest).toHaveBeenCalledWith("s1", "answered", "Refunded today."));
  });

  it("shows only 403 Forbidden to anyone the API doesn't call an admin, and asks for nothing else", async () => {
    const { ApiError } = await import("@/lib/api-client");
    support.checkAdminAccess.mockRejectedValueOnce(new (ApiError as unknown as new (s: number, m: string) => Error)(403, "Admin access required"));
    support.getAdminUsers.mockClear();
    support.getSupportRequestsAdmin.mockClear();
    support.getDuplicatePayments.mockClear();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    expect(await screen.findByRole("heading", { name: "403 Forbidden" })).toBeInTheDocument();
    expect(container.textContent).toBe("403 Forbidden");
    expect(screen.queryByRole("button")).toBeNull();
    expect(support.getAdminUsers).not.toHaveBeenCalled();
    expect(support.getSupportRequestsAdmin).not.toHaveBeenCalled();
    expect(support.getDuplicatePayments).not.toHaveBeenCalled();
  });

  it("draws nothing while access is being checked", async () => {
    support.checkAdminAccess.mockReturnValueOnce(new Promise(() => {}));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).toBe("");
  });
});
