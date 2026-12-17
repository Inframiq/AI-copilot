// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { TailoringProgress, TAILORING_STEPS } from "@/components/builder/TailoringProgress";

const live = () => screen.getByText((_, el) => el?.getAttribute("aria-live") === "polite").textContent;
const moment = () => document.querySelector("svg[data-moment]")?.getAttribute("data-moment");

describe("TailoringProgress", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("goes through the stages on a typical run's pace, the drawing with them", () => {
    render(<TailoringProgress />);
    const seen: (string | null | undefined)[][] = [];
    TAILORING_STEPS.forEach((step, i) => {
      if (i > 0) act(() => vi.advanceTimersByTime((step.at - TAILORING_STEPS[i - 1].at) * 1000));
      seen.push([live(), moment()]);
    });
    expect(seen).toEqual(TAILORING_STEPS.map((s) => [s.label, s.moment]));
    expect(new Set(TAILORING_STEPS.map((s) => s.moment)).size).toBe(5);
  });

  it("never shows the last stage finished, however long the run takes", () => {
    const { container } = render(<TailoringProgress />);
    act(() => vi.advanceTimersByTime(120_000));
    expect(live()).toBe("Scoring the result");
    expect(container.querySelectorAll(".tp-check")).toHaveLength(TAILORING_STEPS.length - 1);
    expect(screen.getByText(/taking longer than usual/i)).toBeTruthy();
  });

  it.each([
    ["check", "Checking the match", "read"],
    ["basics", "Updating skills and headline", "read"],
    ["new_points", "Writing new points", "measure"],
  ] as const)("a %s run says what it is doing", (run, title, first) => {
    render(<TailoringProgress run={run} />);
    expect(screen.getByRole("region", { name: title }).getAttribute("aria-busy")).toBe("true");
    expect(moment()).toBe(first);
  });
});
