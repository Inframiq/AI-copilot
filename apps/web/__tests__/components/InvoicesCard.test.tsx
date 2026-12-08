// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", () => ({ apiClient: { listInvoices: vi.fn(), downloadInvoice: vi.fn() } }));

import { InvoicesCard } from "../../components/account/InvoicesCard";
import { apiClient } from "../../lib/api-client";

const INVOICE = {
  id: "a", kind: "invoice" as const, number: "KX/26-27/00001", refers_to: null,
  issued_at: "2026-12-08T10:00:00Z", total: 60060, currency: "INR", order_id: "order_A",
};
const NOTE = { ...INVOICE, id: "b", kind: "credit_note" as const, number: "KXC/26-27/00001", refers_to: INVOICE.number };

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <InvoicesCard />
    </QueryClientProvider>,
  );
}

describe("InvoicesCard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is hidden until there is an invoice", async () => {
    vi.mocked(apiClient.listInvoices).mockResolvedValue([]);
    setup();
    await vi.waitFor(() => expect(apiClient.listInvoices).toHaveBeenCalled());
    expect(screen.queryByTestId("invoices")).toBeNull();
  });

  it("lists invoices and credit notes, each downloadable", async () => {
    vi.mocked(apiClient.listInvoices).mockResolvedValue([NOTE, INVOICE]);
    vi.mocked(apiClient.downloadInvoice).mockResolvedValue();
    setup();
    expect(await screen.findByText("Tax invoice KX/26-27/00001")).toBeInTheDocument();
    expect(screen.getByText("Credit note KXC/26-27/00001")).toBeInTheDocument();
    expect(screen.getAllByText(/8 Dec 2026 · .*₹600.60/)).toHaveLength(2);
    expect(screen.getByText(/Refund of ₹600.60/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Download tax invoice KX/26-27/00001" }));
    expect(apiClient.downloadInvoice).toHaveBeenCalledWith(INVOICE);
  });

  it("says so when a download fails", async () => {
    vi.mocked(apiClient.listInvoices).mockResolvedValue([INVOICE]);
    vi.mocked(apiClient.downloadInvoice).mockRejectedValue(new Error("x"));
    setup();
    await userEvent.click(await screen.findByRole("button", { name: /Download tax invoice/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not download");
  });
});
