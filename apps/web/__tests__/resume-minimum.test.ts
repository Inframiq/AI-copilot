import { describe, it, expect } from "vitest";
import { hasBody, missingForResume } from "../lib/resume-minimum";

const base = { contact: { name: "Jane", email: "j@x.com" }, experience: [], education: [], skills: [] } as never;
const labels = (c: unknown) => missingForResume(c as never).map((g) => g.label);

describe("missingForResume (the user's rule, 2026-12-08)", () => {
  it("lists every requirement for a résumé of just the header", () => {
    expect(labels(base)).toEqual([
      "A professional summary", "At least 3 skills", "A job or an education entry",
    ]);
  });

  it("is satisfied by a summary, three skills and a job", () => {
    expect(labels({
      ...(base as object), summary: "Engineer.", skills: ["A", "B", "C"],
      experience: [{ company: "Acme", title: "", start: "", bullets: [] }],
    })).toEqual([]);
  });

  it("takes education instead of a job, for a fresher", () => {
    expect(labels({
      ...(base as object), summary: "Student.", skills: ["A", "B", "C"],
      education: [{ institution: "GITAM", degree: "" }],
    })).toEqual([]);
  });

  it("counts a project the résumé already has", () => {
    expect(labels({
      ...(base as object), summary: "S.", skills: ["A", "B", "C"], projects: [{ name: "Chess engine" }],
    })).toEqual([]);
  });

  it("doesn't count blank entries, and asks for name and email when missing", () => {
    expect(labels({
      contact: { name: " ", email: "" }, summary: "  ", skills: ["A", " ", "B"],
      experience: [{ company: "", title: " ", start: "", bullets: [] }], education: [],
    })).toEqual([
      "Name and email", "A professional summary", "At least 3 skills", "A job or an education entry",
    ]);
  });

  it("never asks for the extras", () => {
    const l = labels(base).join(" ").toLowerCase();
    for (const extra of ["achievement", "certification", "language", "award"]) expect(l).not.toContain(extra);
  });
});

describe("hasBody", () => {
  it("is false for a résumé of just the header", () => {
    expect(hasBody(base)).toBe(false);
    expect(hasBody(null)).toBe(false);
  });

  it("is true for anything below it, so older résumés still export", () => {
    expect(hasBody({ ...(base as object), skills: ["Java"] } as never)).toBe(true);
    expect(hasBody({ ...(base as object), certifications: ["AWS"] } as never)).toBe(true);
    expect(hasBody({ ...(base as object), experience: [{ company: "Acme", title: "", start: "", bullets: [] }] } as never)).toBe(true);
  });
});
