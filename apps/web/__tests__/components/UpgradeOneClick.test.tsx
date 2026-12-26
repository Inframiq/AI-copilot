// @vitest-environment jsdom
// Premium in one click (the user, 2026-12-11: "we need to navigate a lot ...
// make it easier, in one click, maybe from the home page directly"). The top
// bar's Upgrade button and the Dashboard card open checkout directly; so does
// a link with ?upgrade=1, and "Get Premium" on the public pages once the
// visitor has signed in.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Subscription } from "@career-copilot/types";

const nav = vi.hoisted(() => ({ pathname: "/dashboard", search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
}));
vi.mock("@/lib/reveal", async (orig) => ({
  ...(await orig<typeof import("@/lib/reveal")>()),
  useShellRevealed: () => true,
}));
vi.mock("@/components/plans/CheckoutSheet", () => ({
  CheckoutSheet: ({ mode, onClose }: { mode: string; onClose: () => void }) => (
    <div role="dialog" aria-label={`checkout ${mode}`}>
      <button onClick={onClose}>close checkout</button>
    </div>
  ),
}));
const getSubscription = vi.fn();
vi.mock("@/lib/api-client", () => ({ apiClient: { getSubscription: () => getSubscription() } }));

import { UpgradeButton } from "@/components/plans/UpgradeButton";
import { PremiumCard } from "@/components/plans/PremiumCard";
import { UpgradeHost } from "@/components/plans/UpgradeHost";
import { PublicPlanCards } from "@/components/plans/PublicPlanCards";
import {
  rememberUpgradeIntent, takeUpgradeIntent, upgradeOffer, useUpgradeStore,
} from "@/stores/upgrade-store";

const DAY = 86_400_000;
const free: Subscription = {
  plan: "free", status: "active", credits_remaining: 12, credits_allotment: 50, current_period_end: null,
  renews: false, costs: {},
};
const premium = (daysLeft: number, paid = true): Subscription => ({
  plan: "premium", status: "active", credits_remaining: 400, credits_allotment: 600, renews: !paid, paid,
  current_period_end: new Date(Date.now() + daysLeft * DAY).toISOString(), costs: {},
});

function renderWith(ui: React.ReactNode, sub: Subscription = free) {
  getSubscription.mockResolvedValue(sub);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}<UpgradeHost /></QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  useUpgradeStore.setState({ open: false });
  nav.pathname = "/dashboard";
  nav.search = "";
  localStorage.clear();
});

describe("what is offered", () => {
  it("Upgrade on Free, Renew in the last days of a paid period, nothing otherwise", () => {
    expect(upgradeOffer(undefined)).toBeNull();
    expect(upgradeOffer(free)).toBe("upgrade");
    expect(upgradeOffer(premium(3))).toBe("renew");
    expect(upgradeOffer(premium(-1))).toBe("renew");
    expect(upgradeOffer(premium(20))).toBeNull();
    expect(upgradeOffer(premium(2, false))).toBeNull(); // set by hand: refills on its own
  });
});

describe("the top bar's Upgrade button", () => {
  it("opens checkout in one click on Free", async () => {
    renderWith(<UpgradeButton />);
    await userEvent.click(await screen.findByRole("button", { name: /upgrade to premium/i }));
    expect(screen.getByRole("dialog", { name: "checkout upgrade" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "close checkout" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says Renew near the end of a paid period, and opens the renewal", async () => {
    renderWith(<UpgradeButton />, premium(2));
    await userEvent.click(await screen.findByRole("button", { name: /renew premium/i }));
    expect(screen.getByRole("dialog", { name: "checkout renew" })).toBeInTheDocument();
  });

  it("is not there while Premium has a while to run", async () => {
    renderWith(<UpgradeButton />, premium(20));
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /premium/i })).toBeNull();
  });
});

describe("the Dashboard card", () => {
  it("says what Premium gives, with the price and what is added, and opens checkout", async () => {
    renderWith(<PremiumCard />);
    const card = await screen.findByRole("region", { name: "Get Premium" });
    expect(card).toHaveTextContent("1000 credits for 30 days.");
    expect(card).toHaveTextContent("₹399 + GST and fees, no automatic renewal.");
    await userEvent.click(screen.getByRole("button", { name: /upgrade/i }));
    expect(screen.getByRole("dialog", { name: "checkout upgrade" })).toBeInTheDocument();
  });

  it("near the end of a paid period, says when it ends", async () => {
    renderWith(<PremiumCard />, premium(2));
    const card = await screen.findByRole("region", { name: "Renew Premium" });
    expect(card).toHaveTextContent(/Premium ends on/);
  });
});

describe("opening checkout from outside the app", () => {
  it("a link with ?upgrade=1 opens it, and the parameter goes", async () => {
    nav.search = "upgrade=1&tab=x";
    renderWith(null);
    expect(await screen.findByRole("dialog", { name: "checkout upgrade" })).toBeInTheDocument();
    expect(nav.replace).toHaveBeenCalledWith("/dashboard?tab=x", { scroll: false });
  });

  it("'Get Premium' on the public page opens checkout once the app opens", async () => {
    const qc = new QueryClient();
    render(<QueryClientProvider client={qc}><PublicPlanCards /></QueryClientProvider>);
    await userEvent.click(screen.getByRole("link", { name: "Get Premium" }));
    renderWith(null);
    expect(await screen.findByRole("dialog", { name: "checkout upgrade" })).toBeInTheDocument();
    expect(takeUpgradeIntent()).toBe(false); // used once
  });

  it("'Get started free' asks for no payment", async () => {
    const qc = new QueryClient();
    render(<QueryClientProvider client={qc}><PublicPlanCards /></QueryClientProvider>);
    await userEvent.click(screen.getByRole("link", { name: "Get started free" }));
    expect(takeUpgradeIntent()).toBe(false);
  });

  it("waits through onboarding, which has its own plan choice", async () => {
    rememberUpgradeIntent();
    nav.pathname = "/onboarding";
    renderWith(null);
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(takeUpgradeIntent()).toBe(true); // still waiting for the dashboard
  });

  it("does nothing for an account already on Premium (paid during onboarding)", async () => {
    rememberUpgradeIntent();
    renderWith(null, premium(29));
    await act(async () => {});
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("an old wish to pay is forgotten", () => {
    localStorage.setItem("kx-upgrade-intent", String(Date.now() - 31 * 60 * 1000));
    expect(takeUpgradeIntent()).toBe(false);
  });
});
