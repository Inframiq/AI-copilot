// @vitest-environment jsdom
// The user, 2026-12-08: Analytics' résumé card is the same lifetime count
// as the Dashboard's (GET /resumes/made), deleted ones included.
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getResumesMade: vi.fn().mockResolvedValue({ built: 2, tailored: 9, total: 11 }),
    getJds: vi.fn().mockResolvedValue([]),
    updateJdStatus: vi.fn().mockResolvedValue({}),
    getSubscription: vi.fn().mockResolvedValue({ plan: "free", credits_remaining: 34, credits_allotment: 50, costs: {} }),
  },
}));

import AnalyticsPage from "../app/(app)/analytics/page";
import { apiClient } from "@/lib/api-client";
import { lastWeeks } from "@/components/analytics/WeekChart";
import type { JobDescription } from "@career-copilot/types";

const job = (id: number, x: Partial<JobDescription> = {}): JobDescription => ({
  id: `j${id}`,
  user_id: "u1",
  title: `Job ${id}`,
  raw_text: "",
  parsed_skills: [],
  status: "not_applied",
  created_at: new Date(Date.now() - id * 86_400_000).toISOString(),
  ats_score: null,
  ...x,
});

function open(jds: JobDescription[]) {
  vi.mocked(apiClient.getJds).mockResolvedValueOnce(jds);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><AnalyticsPage /></QueryClientProvider>);
}

describe("Analytics page", () => {
  it("shows the lifetime count of résumés made", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><AnalyticsPage /></QueryClientProvider>);
    const label = await screen.findByText("Resumes Made", {}, { timeout: 5000 });
    const card = label.closest("dt")!.parentElement as HTMLElement;
    await waitFor(() => expect(card.textContent).toContain("11"));
    expect(screen.queryByText("Resumes Created")).toBeNull();
  });

  it("counts how far each job got, a later stage including the ones before it", async () => {
    open([job(1, { status: "offer", ats_score: 82 }), job(2, { status: "interview", ats_score: 60 }), job(3, { status: "rejected" }), job(4)]);
    const title = await screen.findByRole("heading", { name: "1 offer from 4 jobs" }, { timeout: 5000 });
    const stages = within(title.closest("section")!).getAllByRole("listitem").map((li) => li.textContent);
    expect(stages).toEqual(["4Analyzed", "1Strong match25%", "2Interview50%", "1Final round25%", "1Offer25%"]);
  });

  it("lists the best score first, unscored jobs last, the rest behind Show all", async () => {
    open([job(1), ...[50, 90, 70, 60, 80, 40].map((ats_score, i) => job(i + 2, { ats_score }))]);
    const list = (await screen.findByRole("heading", { name: /Your jobs/ }, { timeout: 5000 })).closest("section")!;
    const rows = () => within(list).getAllByRole("listitem").map((a) => a.textContent!);
    expect(rows()).toHaveLength(6);
    expect(rows()[0]).toContain("90%");
    fireEvent.click(within(list).getByRole("button", { name: "Show all 7" }));
    expect(rows()).toHaveLength(7);
    expect(rows()[6]).toContain("Not scored");
  });

  it("sets a job's status in the list, and the chart follows", async () => {
    open([job(1, { status: "applied" }), job(2)]);
    const select = await screen.findByRole("combobox", { name: "Status of Job 1" }, { timeout: 5000 });
    expect(screen.queryByRole("link", { name: /Update/ })).toBeNull();
    fireEvent.change(select, { target: { value: "interview" } });
    expect(await screen.findByRole("heading", { name: "1 interview from 2 jobs" })).toBeInTheDocument();
    expect(apiClient.updateJdStatus).toHaveBeenCalledWith("j1", "interview");
  });

  it("says so and goes back when a status isn't saved", async () => {
    vi.mocked(apiClient.updateJdStatus).mockRejectedValueOnce(new Error("offline"));
    open([job(1, { status: "applied" })]);
    const select = await screen.findByRole("combobox", { name: "Status of Job 1" }, { timeout: 5000 });
    vi.mocked(apiClient.getJds).mockResolvedValueOnce([job(1, { status: "applied" })]);
    fireEvent.change(select, { target: { value: "offer" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("The status wasn't saved. Try again.");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Status of Job 1" })).toHaveValue("applied"));
  });

  it("puts a job stamped slightly ahead of this computer's clock in this week", () => {
    const now = Date.now();
    const weeks = lastWeeks([job(0, { created_at: new Date(now + 60_000).toISOString() }), job(8), job(60)], now);
    expect(weeks.map((w) => w.jobs.length)).toEqual([0, 0, 0, 0, 1, 1]);
  });
});
