// @vitest-environment jsdom
// The user, 2026-12-08: Analytics' résumé card is the same lifetime count
// as the Dashboard's (GET /resumes/made), deleted ones included.
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getResumesMade: vi.fn().mockResolvedValue({ built: 2, tailored: 9, total: 11 }),
    getJds: vi.fn().mockResolvedValue([]),
    getSubscription: vi.fn().mockResolvedValue({ plan: "free", credits_remaining: 34, credits_allotment: 50, costs: {} }),
  },
}));

import AnalyticsPage from "../app/(app)/analytics/page";

describe("Analytics page", () => {
  it("shows the lifetime count of résumés made", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><AnalyticsPage /></QueryClientProvider>);
    const label = await screen.findByText("Resumes Made", {}, { timeout: 5000 });
    const card = label.closest("dt")!.parentElement as HTMLElement;
    await waitFor(() => expect(card.textContent).toContain("11"));
    expect(screen.queryByText("Resumes Created")).toBeNull();
  });
});
