// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { ScoreRail, type ScoreRailProps } from "@/components/studio/review/ScoreRail";

function props(over: Partial<ScoreRailProps> = {}): ScoreRailProps {
  return {
    before: 42, after: 60, updating: false, stale: false, onRetryScore: vi.fn(),
    pointsOn: 3, pointsTotal: 5, skillsAdded: 2,
    onAutoSelect: vi.fn(), onClear: vi.fn(), onApply: vi.fn(), canApply: true,
    onTryAnother: vi.fn(), reusedRun: false,
    again: { label: "Try another version", cost: "10 credits" },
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
    render(<ScoreRail {...props({ breakdown: [{ key: "skills", delta: 18 }] })} />);
    expect(screen.getByTestId("rail-score").parentElement!.className).toContain("max-h-[calc(100dvh-7rem)]");
    const actions = screen.getByTestId("rail-actions");
    expect(actions.className).toContain("shrink-0");
    for (const name of [/apply & preview/i, /auto-select/i, /clear all/i]) {
      expect(actions.contains(screen.getByRole("button", { name }))).toBe(true);
    }
    expect(screen.getByTestId("rail-score").className).toContain("overflow-y-auto");
  });

  // The user, 2026-12-14: it folded open inside the panel, where a laptop
  // had no room for it and the score scrolled away.
  describe("the breakdown popup", () => {
    const open = () => {
      render(<><ScoreRail {...props({ breakdown: [{ key: "skills", delta: 18 }] })} /><p>elsewhere</p></>);
      const line = screen.getByRole("button", { name: "Where the +18.0 comes from" });
      expect(line.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(line);
      expect(line.getAttribute("aria-expanded")).toBe("true");
      return line;
    };
    const gone = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    it("opens beside the panel, not in the part that scrolls", () => {
      open();
      const popup = screen.getByRole("dialog", { name: "Where the +18.0 comes from" });
      expect(popup.textContent).toContain("Skills+18.0");
      expect(screen.getByTestId("rail-score").parentElement!.contains(popup)).toBe(false);
    });

    it("closes on its line, a press elsewhere, Escape and its own button", async () => {
      const line = open();
      fireEvent.click(line);
      await gone();
      fireEvent.click(line);
      fireEvent.pointerDown(screen.getByText("elsewhere"));
      await gone();
      fireEvent.click(line);
      fireEvent.pointerDown(screen.getByText("Skills"));
      expect(line.getAttribute("aria-expanded")).toBe("true");
      fireEvent.keyDown(document, { key: "Escape" });
      expect(document.activeElement).toBe(line);
      await gone();
      fireEvent.click(line);
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(document.activeElement).toBe(line);
      await gone();
    });

    it("says so when nothing has moved the score", () => {
      render(<ScoreRail {...props({ after: 42, breakdown: [{ key: "start", delta: 0 }] })} />);
      fireEvent.click(screen.getByRole("button", { name: "Where the score comes from" }));
      expect(screen.getByRole("dialog").textContent).toContain("No changes to the score yet.");
    });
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
