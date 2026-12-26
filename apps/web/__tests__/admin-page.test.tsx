// @vitest-environment jsdom
import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const leaveMock = vi.fn();
const support = vi.hoisted(() => ({
  getSupportRequestsAdmin: vi.fn().mockResolvedValue([]),
  updateSupportRequest: vi.fn().mockResolvedValue({}),
  getDuplicatePayments: vi.fn().mockResolvedValue([]),
  getLutAlert: vi.fn().mockResolvedValue({ level: null, message: null }),
  updateDuplicatePayment: vi.fn(),
  checkAdminAccess: vi.fn().mockResolvedValue(true),
  getAdminUsers: vi.fn().mockResolvedValue([]),
  extendUserPremium: vi.fn(),
  getAnalyticsAdmin: vi.fn(),
  getAdminLogs: vi.fn().mockResolvedValue([]),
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

/** Admin opens on the Overview; this goes to a section. */
const goTo = async (name: RegExp) => userEvent.click((await screen.findAllByRole("button", { name }))[0]);
const openUser = async (name: RegExp) => userEvent.click(await screen.findByRole("button", { name }));

describe("Admin page", () => {
  // The open section is kept in the address.
  beforeEach(() => window.history.replaceState(null, "", "/"));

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
      await goTo(/^Users/);
      await screen.findByText("buyer@example.com");
    };

    it("adds the days to the end date on screen and shows the new one", async () => {
      await open([buyer]);
      support.extendUserPremium.mockResolvedValue({ ...buyer, current_period_end: "2099-01-13T06:30:00.123456+00:00" });
      expect(screen.getByText("Ends 10 Jan 2099")).toBeInTheDocument();
      await openUser(/buyer@example.com/);
      await userEvent.click(screen.getByRole("button", { name: "Extend Premium" }));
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
      await openUser(/buyer@example.com/);
      await userEvent.click(screen.getByRole("button", { name: "Extend Premium" }));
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
      await openUser(/buyer@example.com/);
      await userEvent.click(screen.getByRole("button", { name: "Extend Premium" }));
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
      for (const who of [/buyer@example.com/, /ended@example.com/, /free@example.com/]) {
        await openUser(who);
        expect(await screen.findByRole("button", { name: "Refill credits" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Extend Premium" })).toBeNull();
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      }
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
    await goTo(/^Users/);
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
    expect(screen.getByRole("status")).toHaveTextContent(/^3 users/);
    expect(screen.getAllByRole("row")).toHaveLength(4);
  });

  it("keeps the API's order, latest change first, and says what changed", async () => {
    const person = { created_at: null, last_sign_in_at: null, status: "active", credits_remaining: 1, credits_allotment: 1,
      plan: "free", paid: false, current_period_end: null };
    support.getAdminUsers.mockResolvedValue([
      { ...person, id: "a", name: "Old User", email: "old@example.com", plan: "premium", paid: true, last_change: "premium_bought", last_change_at: new Date().toISOString() },
      { ...person, id: "b", name: "New User", email: "new@example.com", last_change: "joined", last_change_at: "2026-01-05T06:30:00Z" },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await goTo(/^Users/);
    await screen.findByText("old@example.com");
    const [, first, second] = screen.getAllByRole("row");
    expect(first).toHaveTextContent(/old@example.com.*Bought PremiumToday, /);
    expect(second).toHaveTextContent(/new@example.com.*Joined5 Jan 2026, /);
  });

  it("opens a user's record from the row, with the whole email, and asks the server nothing", async () => {
    const email = "a.very.long.address.that.the.list.cuts.short@example.com";
    support.getAdminUsers.mockResolvedValue([
      { id: "a", name: "Asha Rao", email, plan: "premium", paid: true, status: "active", credits_remaining: 612, credits_allotment: 625,
        created_at: "2026-01-05T06:30:00Z", last_sign_in_at: null, current_period_end: "2099-01-10T06:30:00Z",
        last_change: "premium_bought", last_change_at: "2026-01-06T06:30:00Z" },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await goTo(/^Users/);
    await userEvent.click(await screen.findByText("612 of 625"));
    const loads = support.getAdminUsers.mock.calls.length;
    const record = await screen.findByRole("dialog", { name: "Asha Rao" });
    for (const text of [email, "Paid", "612 of 625", "10 Jan 2099", /^5 Jan 2026, /, /^Bought Premium, 6 Jan 2026, /]) {
      expect(within(record).getByText(text)).toBeInTheDocument();
    }
    expect(support.getAdminUsers.mock.calls.length).toBe(loads);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // By keyboard, from the name.
    screen.getByRole("button", { name: /Asha Rao/ }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Asha Rao" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // One sheet at a time.
    await openUser(/Asha Rao/);
    await userEvent.click(screen.getByRole("button", { name: "Extend Premium" }));
    expect(await screen.findByRole("dialog", { name: "Extend Premium" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  describe("Logs", () => {
    const open = async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <AdminPage />
        </QueryClientProvider>
      );
      await userEvent.click(await screen.findByRole("button", { name: "Logs" }));
    };
    const entry = { created_at: "2026-01-05T06:30:00Z", admin_email: "admin@example.com" };

    it("shows who did what, and to whom", async () => {
      support.getAdminLogs.mockResolvedValue([
        { ...entry, id: "1", action: "premium_given", detail: "Credits 25 to 600", account_id: "u1", account_name: "Asha Rao", account_email: "asha@example.com" },
        { ...entry, id: "2", action: "credits_refilled", detail: null, account_id: "u2", account_name: null, account_email: null },
        { ...entry, id: "3", action: "coupon_deleted", detail: "LAUNCH20", account_id: null, account_name: null, account_email: null },
      ]);
      await open();
      const cells = (el: HTMLElement) => within(el).getAllByRole("cell").slice(1).map((c) => c.textContent);
      await screen.findByText("Upgraded to Premium");
      expect(screen.getAllByRole("row").slice(1).map(cells)).toEqual([
        ["admin@example.com", "Upgraded to Premium", "Asha Raoasha@example.com", "Credits 25 to 600"],
        ["admin@example.com", "Refilled credits", "Deleted account", "-"],
        ["admin@example.com", "Deleted coupon", "-", "LAUNCH20"],
      ]);
    });

    it("tells no actions from a failed load", async () => {
      support.getAdminLogs.mockResolvedValue([]);
      await open();
      expect(await screen.findByText("No admin actions yet.")).toBeInTheDocument();
      support.getAdminLogs.mockRejectedValue(new Error("down"));
      await userEvent.click(screen.getByRole("button", { name: "Feedback" }));
      await userEvent.click(screen.getByRole("button", { name: "Logs" }));
      expect(await screen.findByText("Logs could not be loaded.")).toBeInTheDocument();
    });
  });

  describe("Analytics", () => {
    const use = (calls: number, input_tokens: number, output_tokens: number, cost_usd: number) =>
      ({ calls, input_tokens, output_tokens, cost_usd });
    const figures = (tailored: number) => ({
      days: 30,
      since: "2026-12-09",
      usage_since: "2026-09-03",
      total: use(60, 1_234_567, 45_600, 1.5),
      actions: [
        { action: "tailor", delivered: tailored, failed: 1, ...use(40, 1_000_000, 40_000, 1.2) },
        { action: "cover_letter", delivered: 3, failed: 0, ...use(5, 100_000, 3_000, 0.2) },
        { action: "parse_resume", delivered: 9, failed: 1, ...use(15, 134_567, 2_600, 0.0291) },
      ],
      by_day: [
        { day: "2026-12-10", action: "tailor", delivered: 2, failed: 1 },
        { day: "2026-12-10", action: "cover_letter", delivered: 3, failed: 0 },
      ],
      usage_by_day: [
        { day: "2026-12-10", ...use(50, 1_000_000, 40_000, 1.4) },
        { day: "2026-11-02", ...use(10, 234_567, 5_600, 0.1) },
      ],
      by_model: [
        { model: "gpt-6.2-sol", searches: 0, ...use(4, 300_000, 9_000, 0.69) },
        { model: "gpt-6-luna", searches: 0, ...use(55, 934_567, 36_600, 0.11) },
        { model: "web-search-call", searches: 7, ...use(1, 0, 0, 0.07) },
      ],
      by_user: [
        { user_id: "u1", ...use(50, 1_200_000, 44_000, 1.4) },
        { user_id: "deadbeef-0000", ...use(10, 34_567, 1_600, 0.1) },
      ],
    });
    const cells = (el: HTMLElement) => within(el).getAllByRole("cell").map((c) => c.textContent);
    const tile = (label: string) => screen.getAllByText(label)[0].parentElement!.textContent;

    async function open() {
      support.getAnalyticsAdmin.mockReset().mockImplementation(async (p: { hours?: number }) => figures(p.hours ? 2 : 14));
      support.getAdminUsers.mockResolvedValue([
        { id: "u1", email: "asha@example.com", name: "Asha Rao", plan: "free", status: "active", credits_remaining: 1,
          credits_allotment: 50, created_at: null, last_sign_in_at: null, current_period_end: null, paid: false },
      ]);
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <AdminPage />
        </QueryClientProvider>
      );
      await userEvent.click(await screen.findByRole("button", { name: "Analytics" }));
      await screen.findByRole("region", { name: "By model" });
    }

    it("shows cost, input and output tokens, and results with failed runs apart", async () => {
      await open();
      expect(support.getAnalyticsAdmin).toHaveBeenLastCalledWith({ days: 30 });
      expect(tile("Cost")).toContain("$1.50");
      expect(tile("Input tokens")).toBe("Input tokens1.23M1,234,567");
      expect(tile("Output tokens")).toBe("Output tokens45.6K45,600");
      expect(tile("Résumés tailored")).toBe("Résumés tailored141 failed");
      expect(tile("All AI results")).toBe("All AI results262 failed");
      const actions = screen.getByRole("region", { name: "By action" });
      expect(cells(within(actions).getByText("Uploads parsed").closest("tr")!)).toEqual(
        ["Uploads parsed", "9", "1", "135K", "2.6K", "$0.03"],
      );
      // Actions nobody used are behind a button.
      expect(within(actions).queryByText("Notes tidied")).toBeNull();
      await userEvent.click(within(actions).getByRole("button", { name: /^Show \d+ not used$/ }));
      expect(within(actions).getByText("Notes tidied")).toBeTruthy();
      // So does a day from before results were counted.
      const days = screen.getByRole("region", { name: "By day" });
      expect(cells(within(days).getByText("2 Nov").closest("tr")!)).toEqual(
        ["2 Nov 2026", "0", "0", "0", "235K", "5.6K", "$0.10"],
      );
    });

    it("lists Luna, Terra and Sol, used or not, and web searches without tokens", async () => {
      await open();
      const rows = within(screen.getByRole("region", { name: "By model" })).getAllByRole("row").slice(1);
      expect(rows.map((r) => cells(r))).toEqual([
        ["Lunagpt-6-luna", "55", "935K", "36.6K", "$0.11"],
        ["TerraNot used", "0", "0", "0", "$0"],
        ["Solgpt-6.2-sol", "4", "300K", "9K", "$0.69"],
        ["Web searches7 made", "1", "0", "0", "$0.07"],
      ]);
    });

    it("shows each account's own tokens and cost by name", async () => {
      await open();
      const users = screen.getByRole("region", { name: "By user" });
      expect(cells((await within(users).findByText("Asha Rao")).closest("tr")!)).toEqual(
        ["Asha Raoasha@example.com", "50", "1.2M", "44K", "$1.40"],
      );
      expect(within(users).getByText("Account deadbeef")).toBeTruthy(); // not in the list of users
    });

    it("covers the last hour", async () => {
      await open();
      await userEvent.click(screen.getByRole("button", { name: "Last hour" }));
      await waitFor(() => expect(support.getAnalyticsAdmin).toHaveBeenLastCalledWith({ hours: 1 }));
      await waitFor(() => expect(tile("Résumés tailored")).toBe("Résumés tailored21 failed"));
      expect(screen.queryByRole("region", { name: "By day" })).toBeNull();
    });

    it("covers a period picked on the calendar, or one day alone", async () => {
      // 01:30 on 18 December in India.
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-17T20:00:00Z") });
      try {
        await open();
        await userEvent.click(screen.getByRole("button", { name: "Custom" }));
        // By label: a search by role reads the whole calendar for each day.
        const sheet = within(screen.getByRole("dialog", { name: "Custom period" }));
        expect(sheet.getByLabelText("18 Dec 2026")).toBeEnabled();
        expect(sheet.getByLabelText("19 Dec 2026")).toBeDisabled();
        expect(sheet.getByRole("button", { name: "Show" })).toBeDisabled();
        await userEvent.click(sheet.getByLabelText("5 Dec 2026"));
        await userEvent.click(sheet.getByLabelText("Month before"));
        await userEvent.click(sheet.getByLabelText("28 Nov 2026")); // earlier: starts over
        await userEvent.click(sheet.getByLabelText("Month after"));
        await userEvent.click(sheet.getByLabelText("3 Dec 2026"));
        await userEvent.click(sheet.getByRole("button", { name: "Show" }));
        await waitFor(() =>
          expect(support.getAnalyticsAdmin).toHaveBeenLastCalledWith({ start: "2026-11-28", end: "2026-12-03" }));
        await userEvent.click(screen.getByRole("button", { name: "28 Nov 2026 to 3 Dec 2026" }));
        await userEvent.click(screen.getByLabelText("1 Dec 2026"));
        await userEvent.click(screen.getByRole("button", { name: "Show" }));
        await waitFor(() =>
          expect(support.getAnalyticsAdmin).toHaveBeenLastCalledWith({ start: "2026-12-01", end: "2026-12-01" }));
      } finally {
        vi.useRealTimers();
      }
    });

    it("says when the figures could not be loaded, rather than showing zeros", async () => {
      await open();
      support.getAnalyticsAdmin.mockRejectedValue(new Error("down"));
      await userEvent.click(screen.getByRole("button", { name: "Today" }));
      expect(await screen.findByText("Analytics could not be loaded.")).toBeTruthy();
      expect(screen.queryByText("Input tokens")).toBeNull();
    });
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
    // The Overview puts it first; every other section carries a banner.
    expect(await screen.findByRole("button", { name: /1 payment to refund/ })).toBeInTheDocument();
    await goTo(/^Users/);
    expect(await screen.findByRole("alert")).toHaveTextContent("1 payment to refund");
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(screen.getByText("pay_Late000001")).toBeInTheDocument();
    expect(screen.getByText("₹600.60")).toBeInTheDocument();
    expect(screen.getByText("buyer@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull(); // the tab itself is open
  });

  it("warns before the LUT behind dollar checkout ends, from any tab", async () => {
    const message = "The LUT ends on 31 Mar 2027 (12 days left). After that, US dollar checkout stops.";
    support.getDuplicatePayments.mockResolvedValue([]);
    support.getLutAlert.mockResolvedValueOnce({ level: "warning", message });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    await userEvent.click(screen.getByRole("button", { name: "Feedback" }));
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });

  it("says when a card issued in India paid in US dollars, so Premium was not added", async () => {
    support.getDuplicatePayments.mockResolvedValue([
      {
        id: "d2", user_id: "u2", email: "vpn@example.com", order_id: "order_Usd123456", payment_id: "pay_Usd0000001",
        amount: 515, currency: "USD", mode: "live", detected_at: "2026-12-19T10:00:00Z", refunded_amount: 0,
        resolved_at: null, resolution_note: null, reason: "indian_card",
      },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await goTo(/^Refunds due/);
    expect(screen.getByText("Card issued in India paid in US dollars. Premium was not added.")).toBeInTheDocument();
    expect(screen.getByText("USD 5.15")).toBeInTheDocument();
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

  it("shows a reopened request's earlier reply and the customer's reason, with an empty reply box", async () => {
    support.getDuplicatePayments.mockResolvedValue([]);
    support.getSupportRequestsAdmin.mockResolvedValue([
      {
        id: "s2", user_id: "u1", email: "buyer@example.com", category: "bug",
        message: "Export does nothing.", page: "/studio", status: "open", reply: null, replied_at: null,
        thread: [
          { by: "support", text: "Fixed today, try again.", at: "2026-12-10T10:00:00Z" },
          { by: "customer", text: "Still nothing on Chrome.", at: "2026-12-11T10:00:00Z" },
        ],
        created_at: "2026-12-09T10:00:00Z", account: null, payments: [],
      },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminPage />
      </QueryClientProvider>
    );
    await userEvent.click(await screen.findByRole("button", { name: /^Support/ }));
    expect(screen.getByText("Fixed today, try again.")).toBeInTheDocument();
    expect(screen.getByText("Still nothing on Chrome.")).toBeInTheDocument();
    expect(screen.getByText("Customer reopened")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("The customer reads this in the app.")).toHaveValue("");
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

  describe("Overview", () => {
    const show = () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(<QueryClientProvider client={qc}><AdminPage /></QueryClientProvider>);
    };
    const ticket = { id: "s1", user_id: "u1", email: "buyer@example.com", category: "bug", message: "Stuck.", page: null, status: "open",
      reply: null, replied_at: null, thread: [], created_at: new Date(Date.now() - 5.5 * 3_600_000).toISOString(), account: null, payments: [] };

    it("says what waits and how long, and opens it; a refresh stays there", async () => {
      support.getDuplicatePayments.mockResolvedValue([]);
      support.getSupportRequestsAdmin.mockResolvedValue([ticket]);
      show();
      expect(await screen.findByRole("heading", { name: "1 thing to do" })).toBeInTheDocument();
      const row = screen.getByRole("button", { name: /1 support request to answer/ });
      expect(row).toHaveTextContent("Waiting 5 hours");
      await userEvent.click(row);
      expect(await screen.findByText("Stuck.")).toBeInTheDocument();
      expect(window.location.hash).toBe("#support");
    });

    it("never says there is nothing to do when a list didn't load", async () => {
      support.getDuplicatePayments.mockRejectedValueOnce(new Error("down"));
      support.getSupportRequestsAdmin.mockResolvedValue([]);
      show();
      expect(await screen.findByRole("heading", { name: "Some lists didn't load" })).toBeInTheDocument();
      expect(screen.queryByText("Nothing to do")).toBeNull();
    });

    it("counts accounts, and who paid apart from Premium given by hand", async () => {
      support.getDuplicatePayments.mockResolvedValue([]);
      support.getSupportRequestsAdmin.mockResolvedValue([]);
      const person = { name: null, last_sign_in_at: null, status: "active", credits_remaining: 1, credits_allotment: 1, current_period_end: null };
      support.getAdminUsers.mockResolvedValue([
        { ...person, id: "a", email: "a@example.com", plan: "premium", paid: true, created_at: new Date().toISOString() },
        { ...person, id: "b", email: "b@example.com", plan: "premium", paid: false, created_at: "2026-01-05T06:30:00Z" },
        { ...person, id: "c", email: "c@example.com", plan: "free", paid: false, created_at: "2026-01-05T06:30:00Z" },
      ]);
      show();
      expect(await screen.findByRole("heading", { name: "Nothing to do" })).toBeInTheDocument();
      const figures = within(screen.getByRole("region", { name: "Key figures" }));
      await waitFor(() => expect(figures.getByText("Accounts").parentElement).toHaveTextContent("Accounts31 new in 7 days"));
      expect(figures.getByText("Paid").parentElement).toHaveTextContent("Paid133.3% of accounts");
      expect(figures.getByText("Premium by hand").parentElement).toHaveTextContent("Premium by hand1");
    });
  });

  it("takes Premium away only once it is confirmed", async () => {
    const { apiClient } = await import("@/lib/api-client");
    support.getAdminUsers.mockResolvedValue([
      { id: "a", name: "Asha Rao", email: "asha@example.com", plan: "premium", paid: true, status: "active", credits_remaining: 1000, credits_allotment: 1000,
        created_at: null, last_sign_in_at: null, current_period_end: "2099-01-10T06:30:00Z" },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><AdminPage /></QueryClientProvider>);
    await goTo(/^Users/);
    await openUser(/Asha Rao/);
    // Nothing to refill: it would only set the same balance.
    expect(screen.getByRole("button", { name: "Refill credits" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Downgrade to Free" }));
    expect(apiClient.updateUserPlan).not.toHaveBeenCalled();
    expect(screen.getByText(/This customer paid for it/)).toBeInTheDocument();
    vi.mocked(apiClient.updateUserPlan).mockRejectedValueOnce(new Error("Try later."));
    await userEvent.click(screen.getByRole("button", { name: "Downgrade" }));
    expect(apiClient.updateUserPlan).toHaveBeenCalledExactlyOnceWith("a", "free");
    expect(await screen.findByRole("alert")).toHaveTextContent("Try later.");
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
