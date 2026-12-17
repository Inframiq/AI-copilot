// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("jd=jd-1"),
}));
vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getQuestions: vi.fn().mockResolvedValue([]),
    getMyQuestions: vi.fn().mockResolvedValue([]),
    markQuestionPracticed: vi.fn(),
    getSubscription: vi.fn().mockResolvedValue({ costs: {} }),
  },
}));

import { apiClient } from "@/lib/api-client";
import InterviewPracticePage from "../app/(app)/interview/[sessionId]/page";

describe("practice page", () => {
  it("a link to a set that was replaced leads back to the job's current questions", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      render(
        <QueryClientProvider client={client}>
          <InterviewPracticePage params={Promise.resolve({ sessionId: "old-run" })} />
        </QueryClientProvider>,
      );
    });

    expect(await screen.findByText("No questions here")).toBeInTheDocument();
    expect(screen.getByText(/replaced by a newer one, or removed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open the Interview Center" }));
    expect(push).toHaveBeenCalledWith("/interview?jd=jd-1");
  });

  it("walks the set topic by topic, and a divider opens its first question", async () => {
    const q = (id: string, topic: string, question: string) => ({
      id, topic, question, session_id: "s1", jd_id: "jd-1", jd_title: "Analyst", practiced_at: null,
      source: "jd", basis: "", follow_ups: [], suggested_answer: "", interviewer_intent: "",
    });
    vi.mocked(apiClient.getQuestions).mockResolvedValue([
      q("1", "Technical", "First technical?"),
      q("2", "Behavioral", "The behavioral one?"),
      q("3", "Technical", "Second technical?"),
    ] as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      render(
        <QueryClientProvider client={client}>
          <InterviewPracticePage params={Promise.resolve({ sessionId: "s1" })} />
        </QueryClientProvider>,
      );
    });

    expect(await screen.findByText("First technical?")).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByText("Second technical?")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Technical (2)" })).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByRole("tab", { name: "Behavioral (1)" }));
    expect(screen.getByText("The behavioral one?")).toBeInTheDocument();
    expect(screen.getByText("Question 3 of 3")).toBeInTheDocument();
    // A refresh comes back to this question.
    expect(new URL(window.location.href).searchParams.get("q")).toBe("2");
  });

  it("questions that can't be loaded aren't called replaced or removed", async () => {
    vi.mocked(apiClient.getQuestions).mockRejectedValueOnce(Object.assign(new Error("down"), { status: 0 }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      render(
        <QueryClientProvider client={client}>
          <InterviewPracticePage params={Promise.resolve({ sessionId: "s1" })} />
        </QueryClientProvider>,
      );
    });
    expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument();
    expect(screen.queryByText("No questions here")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("First technical?")).toBeInTheDocument();
  });
});
