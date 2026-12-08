// @vitest-environment jsdom
// The user, 2026-12-08: a skill another one already says is offered for
// removal, never removed for them; a name merely inside another isn't one.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { overlaps } from "../lib/skill-overlap";
import { SkillOverlapNotes } from "../components/resume/SkillOverlapNotes";

describe("overlaps", () => {
  it("finds a skill that is one half of a joined one", () => {
    expect(overlaps(["Critical Thinking", "Critical Thinking and Problem-Solving", "Problem Solving"])).toEqual([
      { part: "Critical Thinking", whole: "Critical Thinking and Problem-Solving" },
      { part: "Problem Solving", whole: "Critical Thinking and Problem-Solving" },
    ]);
    expect(overlaps(["Data Quality & Compliance", "data quality"])).toEqual([
      { part: "data quality", whole: "Data Quality & Compliance" },
    ]);
    expect(overlaps(["Word, Excel, Outlook", "Excel"])).toEqual([{ part: "Excel", whole: "Word, Excel, Outlook" }]);
  });

  it.each([
    ["SQL", "Spark SQL"], ["SQL", "PL/SQL"], ["CI", "CI/CD"], ["Azure", "Azure DevOps"],
    ["Malware Analysis", "Static Malware Analysis"], ["AI Automation", "AI & Automation"],
  ])("never flags %s beside %s", (a, b) => {
    expect(overlaps([a, b])).toEqual([]);
  });
});

describe("SkillOverlapNotes", () => {
  beforeEach(() => localStorage.clear());
  const skills = ["Critical Thinking", "Critical Thinking and Problem-Solving", "SQL"];

  it("removes the part only when asked", () => {
    const onRemove = vi.fn();
    render(<SkillOverlapNotes skills={skills} onRemove={onRemove} />);
    expect(screen.getByText(/is already part of/).textContent).toBe(
      "Critical Thinking is already part of Critical Thinking and Problem-Solving.",
    );
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove Critical Thinking" }));
    expect(onRemove).toHaveBeenCalledWith("Critical Thinking");
  });

  it("Keep both hides the note, and it stays hidden", () => {
    const { unmount } = render(<SkillOverlapNotes skills={skills} onRemove={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Keep both" }));
    expect(screen.queryByText(/is already part of/)).toBeNull();
    unmount();
    render(<SkillOverlapNotes skills={skills} onRemove={() => {}} />);
    expect(screen.queryByText(/is already part of/)).toBeNull();
  });

  it("shows nothing without an overlap", () => {
    const { container } = render(<SkillOverlapNotes skills={["SQL", "Spark SQL"]} onRemove={() => {}} />);
    expect(container.innerHTML).toBe("");
  });
});
