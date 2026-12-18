// @vitest-environment jsdom
// The public plan cards price by location, never a toggle (the user,
// 2026-12-18): rupees in India, US dollars elsewhere.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const located = vi.hoisted(() => ({ value: { dollars: false, ready: true } }));
vi.mock("@/lib/premium-price", () => ({ usePremiumPrice: () => located.value }));

import { PublicPlanCards } from "@/components/plans/PublicPlanCards";

describe("PublicPlanCards", () => {
  it("in India: the rupee price before taxes, and what checkout adds", () => {
    located.value = { dollars: false, ready: true };
    render(<PublicPlanCards />);
    expect(screen.getByTestId("price-Premium").textContent).toBe("₹499");
    // Struck through above it (the user, 2026-12-19); Free has none.
    expect(screen.getByTestId("was-Premium").textContent).toBe("Was ₹799");
    expect(screen.getByText("Launch offer · 37% off")).toBeTruthy();
    expect(screen.queryByTestId("was-Free")).toBeNull();
    expect(screen.getByText("+ 18% GST and 2% processing fee, added at checkout")).toBeTruthy();
    expect(screen.getByTestId("price-Free").textContent).toBe("₹0");
  });

  it("outside India: the dollar price, and no way to switch", () => {
    located.value = { dollars: true, ready: true };
    render(<PublicPlanCards />);
    expect(screen.getByTestId("price-Premium").textContent).toBe("US$6.99");
    expect(screen.getByTestId("was-Premium").textContent).toBe("Was US$11.99");
    expect(screen.getByText("Launch offer · 41% off")).toBeTruthy();
    expect(screen.getByText("+ 3% international processing fee, added at checkout")).toBeTruthy();
    expect(screen.getByTestId("price-Free").textContent).toBe("US$0");
    expect(screen.queryByRole("group", { name: "Show prices for" })).toBeNull();
    expect(screen.queryByRole("button", { name: /India|International/ })).toBeNull();
  });
});
