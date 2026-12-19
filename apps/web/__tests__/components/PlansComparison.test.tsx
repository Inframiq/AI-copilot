// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api-client", () => ({ apiClient: { getPlans: vi.fn() } }));
// Where the visitor is (lib/premium-price): India unless a test says otherwise.
const located = vi.hoisted(() => ({ value: { dollars: false, ready: true } }));
vi.mock("@/lib/premium-price", () => ({ usePremiumPrice: () => located.value }));

import { PlansComparison } from "../../components/plans/PlansComparison";
import { apiClient } from "../../lib/api-client";
import type { Plan } from "@career-copilot/types";

const CATALOG: { plans: Plan[] } = {
  plans: [
    { id: "free", name: "Free", tagline: "Get started with résumé tailoring.", price_usd: 0, price_inr: 0, period: null,
      credits: 50, refills: false,
      features: ["Includes:", "Résumé tailoring with an ATS match score",
        "Cover letters, interview questions and bullet rewrites",
        "Credits cover up to:", "5 résumé tailoring runs", "16 cover letters", "50 job description analyses"] },
    { id: "premium", name: "Premium", tagline: "For an active, ongoing job search.", price_usd: 6.99, price_inr: 499, was_usd: 11.99, was_inr: 799, period: "month",
      credits: 600, refills: true,
      features: ["Everything in Free, plus:", "Credits refresh every 30 days", "Priority support",
        "Monthly credits cover up to:", "60 résumé tailoring runs", "200 cover letters", "600 job description analyses"] },
  ],
};

function renderIt(extra: { currentPlan?: string; onChoosePlan?: (id: string) => void } = {}) {
  const onChoosePlan = extra.onChoosePlan ?? vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <PlansComparison currentPlan={extra.currentPlan} onChoosePlan={onChoosePlan} />
    </QueryClientProvider>
  );
  return { onChoosePlan };
}

describe("PlansComparison", () => {
  beforeEach(() => {
    vi.mocked(apiClient.getPlans).mockReset();
    located.value = { dollars: false, ready: true };
  });

  it("renders both plans from the catalog", async () => {
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    renderIt();
    expect(await screen.findByRole("heading", { name: "Free" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Premium" })).toBeInTheDocument();
    expect(screen.getByText("₹499")).toBeInTheDocument();
    // Struck through above it (the user, 2026-12-19).
    expect(screen.getByText("₹799").closest("s")).toBeInTheDocument();
    expect(screen.getByText("Launch offer · 37% off")).toBeInTheDocument();
    expect(screen.getByText("INR, + 18% GST and 2% processing fee, added at checkout")).toBeInTheDocument();
    expect(screen.getByText("Priority support")).toBeInTheDocument();
  });

  it("prices by location: US dollars outside India, with no switch", async () => {
    located.value = { dollars: true, ready: true };
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    renderIt();
    expect(await screen.findByText("$6.99")).toBeInTheDocument();
    expect(screen.getByText("$11.99").closest("s")).toBeInTheDocument();
    expect(screen.getByText("Launch offer · 41% off")).toBeInTheDocument();
    expect(screen.getByText("USD, + 3% international processing fee, added at checkout")).toBeInTheDocument();
    expect(screen.queryByText("₹499")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /India|International/ })).not.toBeInTheDocument();
  });

  it("waits for the location before showing any price", async () => {
    located.value = { dollars: false, ready: false };
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    renderIt();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("₹499")).not.toBeInTheDocument();
    expect(screen.queryByText("$6.99")).not.toBeInTheDocument();
  });

  it("fires onChoosePlan with the plan id", async () => {
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    const { onChoosePlan } = renderIt();
    await userEvent.click(await screen.findByRole("button", { name: "Upgrade to Premium" }));
    expect(onChoosePlan).toHaveBeenCalledWith("premium");
  });

  it("disables the current plan's button and labels it", async () => {
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    const { onChoosePlan } = renderIt({ currentPlan: "free" });
    const currentBtn = await screen.findByRole("button", { name: "Current plan" });
    expect(currentBtn).toBeDisabled();
    await userEvent.click(currentBtn);
    expect(onChoosePlan).not.toHaveBeenCalled();
    // premium button is still active
    expect(screen.getByRole("button", { name: "Upgrade to Premium" })).toBeEnabled();
  });

  it("on Premium, the Premium card renews rather than sitting disabled", async () => {
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    const { onChoosePlan } = renderIt({ currentPlan: "premium" });
    const renew = await screen.findByRole("button", { name: "Renew Premium" });
    expect(renew).toBeEnabled();
    await userEvent.click(renew);
    expect(onChoosePlan).toHaveBeenCalledWith("premium");
    expect(screen.queryByRole("button", { name: "Upgrade to Premium" })).toBeNull();
  });

  it("reads like a pricing page: who each plan is for, and labelled sections", async () => {
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    renderIt();
    expect(await screen.findByText("For an active, ongoing job search.")).toBeInTheDocument();
    expect(screen.getByText("50 credits, one-time")).toBeInTheDocument();
    expect(screen.getByText("600 credits per month")).toBeInTheDocument();
    // Headings head their sections rather than being ticked off as features.
    // What the credits buy is drawn as tiles under its heading (the colon
    // dropped), each tile with its own icon, read out whole.
    expect(screen.getByText("Everything in Free, plus:").querySelector("svg")).toBeNull();
    for (const heading of ["Monthly credits cover up to", "Credits cover up to"]) {
      expect(screen.getByText(heading).querySelector("svg")).toBeNull();
    }
    const tile = screen.getByRole("listitem", { name: "200 cover letters" });
    expect(tile.querySelector("svg")).not.toBeNull();
    expect(tile).toHaveTextContent("200cover letters");
    // And every feature has an icon too.
    expect(screen.getByText("Priority support").closest("li")?.querySelector("svg")).not.toBeNull();
  });

  it("shows only the first section on the compact onboarding cards", async () => {
    vi.mocked(apiClient.getPlans).mockResolvedValue(CATALOG);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PlansComparison variant="compact" onChoosePlan={vi.fn()} />
      </QueryClientProvider>
    );
    expect(await screen.findByText("Priority support")).toBeInTheDocument();
    expect(screen.queryByText("Monthly credits cover up to:")).toBeNull();
  });
});
