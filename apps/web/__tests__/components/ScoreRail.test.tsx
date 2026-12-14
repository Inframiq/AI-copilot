// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { ScoreRail, type ScoreRailProps } from "@/components/studio/review/ScoreRail";

function props(over: Partial<ScoreRailProps> = {}): ScoreRailProps {
  return {
    before: 42, after: 60, updating: false, stale: false, onRetryScore: vi.fn(),
    pointsOn: 3, pointsTotal: 5, skillsAdded: 2,
    onAutoSelect: vi.fn(), onClear: vi.fn(), onApply: vi.fn(), canApply: true,
    onTryAnother: vi.fn(), reusedRun: false,
    ...over,
  };
}

describe("ScoreRail", () => {
  it("announces each change to the score, up or down", () => {
    const { rerender } = render(<ScoreRail {...props()} />);
    rerender(<ScoreRail {...props({ after: 64 })} />);
    expect(screen.getByText("Score up 4.0 to 64.0")).toBeTruthy();
    rerender(<ScoreRail {...props({ after: 61 })} />);
    expect(screen.getByText("Score down 3.0 to 61.0")).toBeTruthy();
  });

  it("shows the lift from tailoring and the counts", () => {
    render(<ScoreRail {...props()} />);
    expect(screen.getByText("+18.0 from tailoring")).toBeTruthy();
    expect(screen.getByText("Points on").nextSibling?.textContent).toBe("3/5");
    expect(screen.getByText("Skills added").nextSibling?.textContent).toBe("2");
  });

  // It was taller than a laptop's window, with Apply at its foot: out of
  // sight until the very end of the points.
  it("keeps Apply outside what scrolls, in a rail no taller than the window", () => {
    const { container } = render(<ScoreRail {...props({ breakdown: [{ key: "skills", delta: 18 }] })} />);
    expect((container.firstElementChild as HTMLElement).className).toContain("max-h-[calc(100dvh-7rem)]");
    const actions = screen.getByTestId("rail-actions");
    expect(actions.className).toContain("shrink-0");
    for (const name of [/apply & preview/i, /auto-select/i, /clear all/i]) {
      expect(actions.contains(screen.getByRole("button", { name }))).toBe(true);
    }
    expect(screen.getByTestId("rail-score").className).toContain("overflow-y-auto");
    // The breakdown waits behind its title.
    expect(screen.getByText("Where the +18.0 comes from").closest("details")!.open).toBe(false);
  });

  // It opens below the fold on a short window.
  it("brings the breakdown up when it is opened, and leaves the rail alone when closed", () => {
    render(<ScoreRail {...props({ breakdown: [{ key: "skills", delta: 18 }] })} />);
    const scrollTo = vi.fn();
    Object.assign(screen.getByTestId("rail-score"), { scrollTo });
    const details = screen.getByText("Where the +18.0 comes from").closest("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(scrollTo).toHaveBeenCalled();
    scrollTo.mockClear();
    details.open = false;
    fireEvent(details, new Event("toggle"));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("offers a retry when a re-score failed", () => {
    const p = props({ stale: true });
    render(<ScoreRail {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /score didn’t update - retry/i }));
    expect(p.onRetryScore).toHaveBeenCalled();
  });

  it("cannot apply before there is something to apply", () => {
    render(<ScoreRail {...props({ canApply: false })} />);
    expect((screen.getByRole("button", { name: /apply & preview/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disarms Try another version if the confirming click never comes", () => {
    vi.useFakeTimers();
    try {
      const p = props();
      render(<ScoreRail {...p} />);
      fireEvent.click(screen.getByRole("button", { name: /try another version/i }));
      act(() => { vi.advanceTimersByTime(4500); });
      fireEvent.click(screen.getByRole("button", { name: /try another version/i }));
      expect(p.onTryAnother).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
