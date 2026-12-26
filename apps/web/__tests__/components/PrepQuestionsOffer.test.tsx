// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getJdDetails: vi.fn(),
    getSubscription: vi.fn(),
    generateJdPrepQuestions: vi.fn(async () => ({ session_id: "run-1", questions_total: 9 })),
    getPlans: vi.fn(async () => ({
      plans: [{ id: "premium", name: "Premium", price_usd: 6.99, price_inr: 499, was_usd: 11.99, was_inr: 799, period: "30 days", credits: 600, refills: false, features: [] }],
    })),
  },
}));

import { PrepQuestionsOffer } from "../../components/interview/PrepQuestionsOffer";
import { offerPrepQuestions, usePrepQuestionsStore } from "../../stores/prep-questions-store";
import { apiClient } from "../../lib/api-client";

function details(overrides: Record<string, unknown> = {}) {
  return {
    session_id: "run-1", ats_score: 70, resume_id: "r1", resume_title: "R", resume_pdf_url: null,
    session_created_at: null, questions_total: 0, questions_practiced: 0, questions_session_id: null,
    resume_saved: true, ...overrides,
  };
}

function renderOffer() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PrepQuestionsOffer />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  usePrepQuestionsStore.setState({ pending: {}, errors: {}, offer: null });
  vi.mocked(apiClient.getJdDetails).mockResolvedValue(details() as never);
  vi.mocked(apiClient.getSubscription).mockResolvedValue(
    { credits_remaining: 40, costs: { prep_questions: 10 } } as never,
  );
});

describe("PrepQuestionsOffer", () => {
  it("shows nothing until a save asks", () => {
    renderOffer();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks, with the price and the balance, and makes the set only on yes", async () => {
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "Platform Engineer" });
    renderOffer();

    const dialog = await screen.findByRole("dialog", { name: "Make interview questions?" });
    expect(dialog).toHaveTextContent(/For Platform Engineer, built from the résumé you saved/);
    // What the set covers — the three kinds the Interview Center labels.
    expect(screen.getByRole("list", { name: "What the set covers" })).toHaveTextContent(
      /From your résumé.*From the job.*Bridging a gap/,
    );
    expect(dialog).toHaveTextContent(/Costs\s*10 credits/);
    expect(await screen.findByText("40 → 30 left after")).toBeInTheDocument();
    expect(apiClient.generateJdPrepQuestions).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Make questions · 10 credits" }));
    await waitFor(() => expect(apiClient.generateJdPrepQuestions).toHaveBeenCalledWith("jd-1", "run-1"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["Not now", () => fireEvent.click(screen.getByRole("button", { name: "Not now" }))],
    ["the X", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
  ])("%s means no: nothing is made or charged", async (_label, dismiss) => {
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "Platform Engineer" });
    renderOffer();
    await screen.findByRole("dialog");

    dismiss();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(usePrepQuestionsStore.getState().offer).toBeNull();
    expect(apiClient.generateJdPrepQuestions).not.toHaveBeenCalled();
  });

  it("without Premium, says what it is and offers it, with no price in credits", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(
      { plan: "free", status: "active", credits_remaining: 40, costs: { prep_questions: 10 } } as never,
    );
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "", asked: true });
    renderOffer();

    expect(await screen.findByRole("dialog", { name: "Interview prep is part of Premium" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make questions/ })).toBeNull();
    // Price and allowance from the server's plan catalog.
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "Premium · Launch offer: Was ₹499 ₹399 + GST and fees, for 30 days")).toBeInTheDocument();
    expect(screen.getByText(/Adds 600 credits to your balance for 30 days/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upgrade to Premium/ })).toBeInTheDocument();
    expect(apiClient.generateJdPrepQuestions).not.toHaveBeenCalled();
  });

  it("without Premium, a save isn't followed by an offer to buy", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue({ plan: "free", status: "active", costs: {} } as never);
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "" });
    renderOffer();
    await waitFor(() => expect(usePrepQuestionsStore.getState().offer).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("short of credits on Premium, offers to renew instead of upgrading", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue({
      plan: "premium", status: "active", credits_remaining: 3, credits_allotment: 600, renews: true,
      current_period_end: "2026-11-12T00:00:00Z", costs: { prep_questions: 10 },
    } as never);
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "" });
    renderOffer();

    expect(await screen.findByRole("button", { name: /Renew Premium/ })).toBeInTheDocument();
    expect(screen.getByText(/credits otherwise refill on/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Upgrade/ })).toBeNull();
  });

  it("doesn't ask when the run this résumé came from already has a set", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(
      details({ questions_total: 9, questions_session_id: "run-1" }) as never,
    );
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "" });
    renderOffer();

    await waitFor(() => expect(usePrepQuestionsStore.getState().offer).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't ask when the job's set was made from this very résumé, on another run", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(
      details({ session_id: "run-2", questions_total: 9, questions_session_id: "run-1", questions_match_resume: true }) as never,
    );
    offerPrepQuestions({ jdId: "jd-1", sessionId: null, title: "" });
    renderOffer();

    await waitFor(() => expect(usePrepQuestionsStore.getState().offer).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says a new set replaces the job's current one, made from an earlier résumé", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(
      details({
        session_id: "run-2", questions_total: 9, questions_practiced: 4, questions_session_id: "run-1",
        questions_match_resume: false,
      }) as never,
    );
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-2", title: "" });
    renderOffer();

    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /Replaces this job's current 9 questions, made from an earlier résumé \(4 practiced\)/,
    );
  });

  it("a press is answered at once, and says so when the job can't be loaded", async () => {
    let fail!: (e: Error) => void;
    vi.mocked(apiClient.getJdDetails).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)) as never);
    offerPrepQuestions({ jdId: "jd-1", sessionId: null, title: "Platform Engineer", asked: true });
    renderOffer();

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make questions · 10 credits" })).toBeDisabled();
    fail(new Error("down"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Nothing was charged/);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Make questions · 10 credits" })).toBeEnabled());
  });

  it("after a save, a job that can't be loaded isn't asked about later", async () => {
    vi.mocked(apiClient.getJdDetails).mockRejectedValueOnce(new Error("down"));
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-1", title: "" });
    renderOffer();
    await waitFor(() => expect(usePrepQuestionsStore.getState().offer).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks when only an older run has a set", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(
      details({ session_id: "run-2", questions_total: 9, questions_session_id: "run-1" }) as never,
    );
    offerPrepQuestions({ jdId: "jd-1", sessionId: "run-2", title: "" });
    renderOffer();

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});
