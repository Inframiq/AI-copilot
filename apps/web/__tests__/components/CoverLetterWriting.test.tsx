// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { CoverLetterWriting, LETTER_STEPS } from "@/components/cover-letter/CoverLetterWriting";

const live = () => screen.getByText((_, el) => el?.getAttribute("aria-live") === "polite").textContent;

describe("CoverLetterWriting", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("moves through the stages and holds the last until the letter arrives", () => {
    render(<CoverLetterWriting name="Cover letter" retry={null} />);
    expect(live()).toBe("Reading the job");
    act(() => vi.advanceTimersByTime(9_000));
    expect(live()).toBe("Writing the letter");
    expect(screen.queryByText(/longer than usual/)).toBeNull();
    act(() => vi.advanceTimersByTime(120_000));
    expect(live()).toBe(LETTER_STEPS[LETTER_STEPS.length - 1].label);
    expect(screen.getByText(/longer than usual/)).toBeInTheDocument();
  });

  it("offers no retry when the resume it was written from is gone", () => {
    render(<CoverLetterWriting name="Cover letter" failed retry={null} />);
    expect(screen.getByRole("alert")).toHaveTextContent("has been deleted");
    expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to Cover Letters" })).toBeInTheDocument();
  });
});
