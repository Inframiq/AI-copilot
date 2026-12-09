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
