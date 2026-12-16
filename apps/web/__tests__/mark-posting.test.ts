// The posting marked with the skills an analysis named, text unchanged.
import { describe, it, expect } from "vitest";
import { markPosting } from "@/lib/mark-posting";

const marks = (...a: Parameters<typeof markPosting>) =>
  markPosting(...a)
    .filter((r) => r.mark)
    .map((r) => [r.text, r.mark]);

describe("markPosting", () => {
  it("marks each skill where the posting says it, whatever the case", () => {
    const text = "Write SQL daily.\nPython is a plus; sql is not.";
    expect(marks(text, ["SQL"], ["Python"])).toEqual([
      ["SQL", "matched"],
      ["Python", "missing"],
      ["sql", "matched"],
    ]);
    expect(
      markPosting(text, ["SQL"], ["Python"])
        .map((r) => r.text)
        .join(""),
    ).toBe(text);
  });

  it("takes the longest skill, and a hyphen or line break for a space", () => {
    expect(
      marks("Power BI Desktop, stakeholder-reporting", ["Power BI", "Stakeholder Reporting"], ["Power BI Desktop"]),
    ).toEqual([
      ["Power BI Desktop", "missing"],
      ["stakeholder-reporting", "matched"],
    ]);
  });

  it("marks whole words only, and one or two letters only as written", () => {
    expect(marks("Java, not JavaScript. C++ and C. Go far, then go home.", ["Java", "C", "Go"], [])).toEqual([
      ["Java", "matched"],
      ["C", "matched"],
      ["Go", "matched"],
    ]);
    expect(marks("C++ and C# (.NET)", ["C++", "C#", ".NET"], [])).toHaveLength(3);
  });

  it("leaves a posting with nothing to mark alone", () => {
    expect(markPosting("Any text", [], [])).toEqual([{ text: "Any text" }]);
    expect(markPosting("", ["SQL"], [])).toEqual([]);
  });
});
