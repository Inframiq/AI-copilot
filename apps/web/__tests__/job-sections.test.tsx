// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobSection } from "@career-copilot/types";
import { JobSections, skillCounts } from "@/components/jd/JobSections";
import { useTailoringStore } from "@/stores/tailoring-store";

const SECTIONS: JobSection[] = [
  { key: "title", any_one: false, items: [{ name: "Analyst", status: "matched" }] },
  { key: "skills", any_one: false, items: [{ name: "Nessus", status: "missing" }, { name: "Nmap", status: "matched" }] },
  { key: "keywords", any_one: false, items: [{ name: "patch management", status: "partial" }] },
  { key: "preferred", any_one: false, items: [{ name: "dbt", status: "missing" }] },
  { key: "certifications", any_one: true, items: [{ name: "CEH", status: "missing" }, { name: "eJPT", status: "matched" }] },
  { key: "experience", any_one: false, items: [{ name: "B.Tech", status: null }] },
  { key: "responsibilities", any_one: false, items: [{ name: "scan the network", status: "missing" }] },
];

// Everything a job asks for, by kind, not one list of keywords (2026-12-22).
describe("what a job asks for", () => {
  beforeEach(() => useTailoringStore.getState().resetStore());
  afterEach(cleanup);
  const section = (name: string) => within(screen.getByRole("region", { name }));
  const texts = (name: string) => section(name).getAllByRole("listitem").map((li) => li.textContent);

  it("is shown a section for each kind, what the resume has first", () => {
    render(<JobSections sections={SECTIONS} />);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Job title", "Skills and tools1 of 2", "Keywords0 of 1", "Nice to have0 of 1",
      "CertificationsMet - any one is enough", "Experience and education", "Responsibilities0 of 1",
    ]);
    expect(texts("Skills and tools")).toEqual(["Nmap(on the resume)", "Nessus(not on the resume)"]);
    expect(texts("Keywords")).toEqual(["Patch management(partly shown)"]);
  });

  it("keeps a name's own spelling, and claims nothing about what isn't checked", () => {
    render(<JobSections sections={SECTIONS} />);
    expect(texts("Nice to have")).toEqual(["dbt(not on the resume)"]);
    expect(texts("Experience and education")).toEqual(["B.Tech"]);
  });

  it("offers the action on missing skills, keywords and certifications only", () => {
    const action = vi.fn((name: string) => <button type="button">{`Learn ${name}`}</button>);
    render(<JobSections sections={SECTIONS} action={action} />);
    expect(action.mock.calls.map(([name]) => name)).toEqual(["Nessus", "patch management", "dbt", "CEH"]);
  });

  it("folds a long section, and opens it on a tap", () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ name: `Tool${i}`, status: "missing" as const }));
    render(<JobSections sections={[{ key: "skills", any_one: false, items }]} />);
    expect(screen.queryByText("Tool19")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 20 in Skills and tools" }));
    expect(screen.getByText("Tool19")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show fewer in Skills and tools" }));
    expect(screen.queryByText("Tool19")).toBeNull();
  });

  it("counts skills and keywords for the line under the score", () => {
    expect(skillCounts(SECTIONS)).toEqual({ matched: 1, missing: 3, of: "skills and keywords" });
  });

  it("stays with its job in the store, and is absent from an older API", () => {
    const s = () => useTailoringStore.getState();
    const base = { resumeId: "r1", atsScore: 40, matchedSkills: [], missingSkills: [], companyKeywords: [] };
    s().setJd("jd-1", "A job");
    s().setAnalysisResults({ ...base, sections: SECTIONS });
    expect(s().profileAnalysis?.sections).toEqual(SECTIONS);
    s().setAnalysisResults(base);
    expect(s().profileAnalysis?.sections).toBeUndefined();
  });
});
