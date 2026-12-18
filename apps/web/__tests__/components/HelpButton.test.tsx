// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SupportRequest } from "@career-copilot/types";

const api = vi.hoisted(() => ({
  getSupportRequests: vi.fn(),
  raiseSupportRequest: vi.fn(),
  markSupportRepliesSeen: vi.fn(),
  reopenSupportRequest: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({ apiClient: api }));
vi.mock("next/navigation", () => ({ usePathname: () => "/plans" }));

import { HelpButton, SUPPORT_EMAIL } from "@/components/support/HelpButton";

function renderButton() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HelpButton />
    </QueryClientProvider>,
  );
}

const request = (over: Partial<SupportRequest> = {}): SupportRequest => ({
  id: "r1",
  category: "payment",
  message: "I paid but Premium did not show up.",
  status: "open",
  thread: [],
  reply: null,
  replied_at: null,
  created_at: "2026-12-09T10:00:00Z",
  unread: false,
  ...over,
});

beforeEach(() => {
  api.getSupportRequests.mockReset().mockResolvedValue([]);
  api.raiseSupportRequest.mockReset();
  api.markSupportRepliesSeen.mockReset().mockResolvedValue(undefined);
  api.reopenSupportRequest.mockReset();
});

async function open() {
  await userEvent.click(await screen.findByRole("button", { name: /help and support/i }));
}

describe("HelpButton", () => {
  it("opens a panel with the support address, an email link and a copy button", async () => {
    renderButton();
    await open();
    expect(screen.getByRole("dialog", { name: "Need help?" })).toBeInTheDocument();
    expect(screen.getByText(SUPPORT_EMAIL)).toBeInTheDocument();
    const email = screen.getByRole("link", { name: /email app/i });
    expect(email.getAttribute("href")).toMatch(/^mailto:support@inframiq\.com\?subject=/);
  });

  it("offers Gmail and Outlook on the web, which work without an email app (the user, 2026-12-18)", async () => {
    renderButton();
    await open();
    const gmail = new URL(screen.getByRole("link", { name: "Gmail" }).getAttribute("href")!);
    expect(gmail.origin).toBe("https://mail.google.com");
    expect(gmail.searchParams.get("to")).toBe(SUPPORT_EMAIL);
    expect(gmail.searchParams.get("su")).toBe("KripaX support request");
    const outlook = new URL(screen.getByRole("link", { name: "Outlook" }).getAttribute("href")!);
    expect(outlook.origin).toBe("https://outlook.live.com");
    expect(outlook.searchParams.get("to")).toBe(SUPPORT_EMAIL);
    expect(outlook.searchParams.get("subject")).toBe("KripaX support request");
    for (const name of ["Gmail", "Outlook"]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
    }
  });

  it("after the email app link, points to the ways that always work", async () => {
    renderButton();
    await open();
    expect(screen.queryByText(/no email app opened/i)).toBeNull();
    const app = screen.getByRole("link", { name: /email app/i });
    app.addEventListener("click", (e) => e.preventDefault()); // jsdom cannot follow mailto
    await userEvent.click(app);
    expect(screen.getByRole("status")).toHaveTextContent("No email app opened? Use Gmail, Outlook or Copy address.");
  });

  it("copies the address", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderButton();
    await open();
    await userEvent.click(screen.getByRole("button", { name: /copy address/i }));
    expect(writeText).toHaveBeenCalledWith(SUPPORT_EMAIL);
    await waitFor(() => expect(screen.getByRole("button", { name: /copied/i })).toBeInTheDocument());
  });

  it("closes on Escape", async () => {
    renderButton();
    await open();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends a request with a topic and a message, from the page it was opened on", async () => {
    api.raiseSupportRequest.mockResolvedValue(request());
    renderButton();
    await open();
    const send = screen.getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole("combobox"), "payment");
    await userEvent.type(screen.getByRole("textbox"), "short");
    expect(send).toBeDisabled(); // under 10 characters
    await userEvent.type(screen.getByRole("textbox"), " but now long enough");
    await userEvent.click(send);
    expect(api.raiseSupportRequest).toHaveBeenCalledWith({
      category: "payment",
      message: "short but now long enough",
      page: "/plans",
    });
    expect(await screen.findByText("Request sent")).toBeInTheDocument();
  });

  it("warns never to share card details on a payment request", async () => {
    renderButton();
    await open();
    await userEvent.selectOptions(screen.getByRole("combobox"), "payment");
    expect(screen.getByText(/never share card numbers, cvv, upi pin or otps/i)).toBeInTheDocument();
  });

  it("shows why a request was refused", async () => {
    api.raiseSupportRequest.mockRejectedValue(new Error("5 requests are already waiting for a reply."));
    renderButton();
    await open();
    await userEvent.selectOptions(screen.getByRole("combobox"), "other");
    await userEvent.type(screen.getByRole("textbox"), "A question about templates.");
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already waiting for a reply");
  });

  it("marks an unread reply on the button, opens on it, and reads it", async () => {
    api.getSupportRequests.mockResolvedValue([
      request({ status: "answered", reply: "Premium is on your account now.", replied_at: "2026-12-09T12:00:00Z", unread: true }),
    ]);
    renderButton();
    expect(await screen.findByTestId("support-unread-dot")).toBeInTheDocument();
    await open();
    expect(screen.getByRole("tab", { name: /your requests/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Premium is on your account now.")).toBeInTheDocument();
    await waitFor(() => expect(api.markSupportRepliesSeen).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId("support-unread-dot")).toBeNull());
  });

  it("without an unread reply, no dot and nothing marked read", async () => {
    api.getSupportRequests.mockResolvedValue([request()]);
    renderButton();
    await open();
    await userEvent.click(screen.getByRole("tab", { name: /your requests/i }));
    expect(screen.getByText("Waiting for a reply")).toBeInTheDocument();
    expect(screen.queryByTestId("support-unread-dot")).toBeNull();
    expect(api.markSupportRepliesSeen).not.toHaveBeenCalled();
  });

  it("reopens a closed request with a reason instead of a new request (the user, 2026-12-18)", async () => {
    const closed = request({ status: "closed", reply: "Premium is on your account now.", replied_at: "2026-12-09T12:00:00Z" });
    const reopened = request({
      status: "open",
      thread: [
        { by: "support", text: "Premium is on your account now.", at: "2026-12-09T12:00:00Z" },
        { by: "customer", text: "It still says Free on my account.", at: "2026-12-10T09:00:00Z" },
      ],
    });
    api.getSupportRequests.mockResolvedValueOnce([closed]).mockResolvedValue([reopened]);
    api.reopenSupportRequest.mockResolvedValue(reopened);
    renderButton();
    await open();
    await userEvent.click(screen.getByRole("tab", { name: /your requests/i }));
    await userEvent.click(screen.getByRole("button", { name: "Reopen" }));
    const submit = screen.getByRole("button", { name: "Reopen request" });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: /reason for reopening/i }), "It still says Free on my account.");
    await userEvent.click(submit);
    expect(api.reopenSupportRequest).toHaveBeenCalledWith("r1", "It still says Free on my account.");
    expect(await screen.findByText("Waiting for a reply")).toBeInTheDocument();
    expect(screen.getByText("Premium is on your account now.")).toBeInTheDocument();
    expect(screen.getByText("It still says Free on my account.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull(); // open again: nothing to reopen
  });

  it("an answered request can be reopened too; an open one cannot", async () => {
    api.getSupportRequests.mockResolvedValue([
      request({ id: "a", status: "answered", reply: "Done.", replied_at: "2026-12-09T12:00:00Z" }),
      request({ id: "b", status: "open", message: "Another question about credits." }),
    ]);
    renderButton();
    await open();
    await userEvent.click(screen.getByRole("tab", { name: /your requests/i }));
    expect(screen.getAllByRole("button", { name: "Reopen" })).toHaveLength(1);
  });

  it("shows why a reopening was refused", async () => {
    api.getSupportRequests.mockResolvedValue([request({ status: "closed" })]);
    api.reopenSupportRequest.mockRejectedValue(new Error("5 requests are already waiting for a reply."));
    renderButton();
    await open();
    await userEvent.click(screen.getByRole("tab", { name: /your requests/i }));
    await userEvent.click(screen.getByRole("button", { name: "Reopen" }));
    await userEvent.type(screen.getByRole("textbox", { name: /reason for reopening/i }), "Still not settled at all.");
    await userEvent.click(screen.getByRole("button", { name: "Reopen request" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already waiting for a reply");
  });

  it("still lists requests from an API that does not send a thread yet (web deploys first)", async () => {
    api.getSupportRequests.mockResolvedValue([{ ...request({ status: "closed", reply: "Done." }), thread: undefined }]);
    renderButton();
    await open();
    await userEvent.click(screen.getByRole("tab", { name: /your requests/i }));
    expect(screen.getByText("Done.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
  });

  it("is a labelled button anyone can find, not a bare icon (the user, 2026-12-11)", async () => {
    renderButton();
    const button = await screen.findByRole("button", { name: /help and support/i });
    expect(button).toHaveTextContent("Help & support");
    expect(button).toHaveTextContent("Help");
  });
});
