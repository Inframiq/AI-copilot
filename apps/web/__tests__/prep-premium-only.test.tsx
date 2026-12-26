// @vitest-environment jsdom
// Interview prep is Premium's (the user, 2026-12-26): both of its pages say
// so and offer Premium, and show no questions.
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("jd=jd-1"),
}));
const api = vi.hoisted(() => ({
  getMyQuestions: vi.fn(async () => []),
  getQuestions: vi.fn(async () => { throw Object.assign(new Error("Interview prep is part of Premium."), { status: 403 }); }),
  getJds: vi.fn(async () => []),
  getLatestSession: vi.fn(async () => ({ session_id: null })),
  getPlans: vi.fn(async () => ({ plans: [] })),
  getSubscription: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({ apiClient: api }));

import CenterPage from "../app/(app)/interview/page";
import PracticePage from "../app/(app)/interview/[sessionId]/page";

const show = async (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>); });
};
const PAGES: [string, () => React.ReactElement][] = [
  ["the Interview Center", () => <CenterPage />],
  ["a practice page", () => <PracticePage params={Promise.resolve({ sessionId: "s1" })} />],
];
const LOCKED = { name: "Interview prep is part of Premium" };

describe.each(PAGES)("%s", (_name, page) => {
  beforeEach(cleanup);

  it("is closed on Free, with Premium one press away", async () => {
    api.getSubscription.mockResolvedValue({ plan: "free", status: "active", costs: {} });
    await show(page());
    expect(await screen.findByRole("region", LOCKED)).toHaveTextContent(/already made are kept/);
    expect(screen.getByRole("button", { name: /Upgrade to Premium/ })).toBeInTheDocument();
    expect(screen.queryByText(/Can't reach the server/)).toBeNull();
  });

  it("sells nothing while Premium is paused for a dispute", async () => {
    api.getSubscription.mockResolvedValue({ plan: "premium", status: "paused", costs: {} });
    await show(page());
    expect(await screen.findByRole("region", LOCKED)).toHaveTextContent(/paused while a payment dispute/);
    expect(screen.queryByRole("button", { name: /Premium/ })).toBeNull();
  });

  it("is open on Premium", async () => {
    api.getSubscription.mockResolvedValue({ plan: "premium", status: "active", costs: {} });
    await show(page());
    // Past the placeholders: its own content, or its own error.
    expect(await screen.findByText(/No interview questions yet|Can't reach the server/)).toBeInTheDocument();
    expect(screen.queryByRole("region", LOCKED)).toBeNull();
  });
});
