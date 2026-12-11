// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PublicPlanCards } from "@/components/plans/PublicPlanCards";

describe("PublicPlanCards", () => {
  it("leads with the India price before taxes, says what checkout adds, and switches to the international one", async () => {
    render(<PublicPlanCards />);
    expect(screen.getByTestId("price-Premium").textContent).toBe("₹499");
    expect(screen.getByText("+ 18% GST and 2% processing fee, added at checkout")).toBeTruthy();
    expect(screen.getByTestId("price-Free").textContent).toBe("₹0");

    await userEvent.click(screen.getByRole("button", { name: "International ($)" }));
    expect(screen.getByTestId("price-Premium").textContent).toBe("US$5");
    expect(screen.getByText("+ 3% international processing fee, added at checkout")).toBeTruthy();
    expect(screen.getByTestId("price-Free").textContent).toBe("US$0");
    expect(screen.getByRole("button", { name: "International ($)" }).getAttribute("aria-pressed")).toBe("true");
  });
});
