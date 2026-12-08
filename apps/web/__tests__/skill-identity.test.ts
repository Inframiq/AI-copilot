// The user, 2026-12-08: skills held repeats and the same skill in other
// wording. The review's merge lists each skill once.
import { describe, it, expect } from "vitest";
import { skillKey, uniqueSkills } from "../lib/skill-identity";
import { buildMergedContent } from "../stores/tailoring-store";
import type { ResumeContent } from "@career-copilot/types";

describe("skillKey", () => {
  it.each([
    ["jQuery", "JQuery"], ["Problem-Solving", "Problem Solving"], ["Node.js", "NodeJS"],
    ["Data Analysis & Reporting", "Data Analysis and Reporting"], ["Communication Skills", "Communication"],
    ["MS Excel", "Excel"], ["Python (Basic)", "Python"],
  ])("%s is %s", (a, b) => expect(skillKey(a)).toBe(skillKey(b)));

  it.each([
    ["SQL", "Spark SQL"], ["C", "C++"], ["C", "C#"], ["AI & Automation", "AI Automation"],
    ["Excel", "Advanced Excel"], ["Critical Thinking", "Critical Thinking and Problem-Solving"],
  ])("%s is not %s", (a, b) => expect(skillKey(a)).not.toBe(skillKey(b)));

  it("keeps the first spelling", () => {
    expect(uniqueSkills(["JQuery", "jQuery", "SQL"])).toEqual(["JQuery", "SQL"]);
  });
});

describe("the review's merge", () => {
  const resume = {
    contact: { name: "A", email: "a@x.com" }, experience: [], education: [],
    skills: ["JQuery", "Problem-Solving", "SQL", "sql"],
  } as unknown as ResumeContent;

  it("lists each skill once, a picked suggestion in other wording included", () => {
    const merged = buildMergedContent(resume, resume, {
      "skill_add:jQuery": "accept", "skill_add:Problem Solving": "accept", "skill_add:Kubernetes": "accept",
    }, ["jQuery", "Problem Solving", "Kubernetes"]);
    expect(merged.skills).toEqual(["JQuery", "Problem-Solving", "SQL", "Kubernetes"]);
  });

  it("doesn't add a skill fix the résumé has in other wording", () => {
    const merged = buildMergedContent(resume, resume, { "fix:s1": "accept" }, [],
      [{ id: "s1", type: "skill", text: "problem solving" } as never]);
    expect(merged.skills).toEqual(["JQuery", "Problem-Solving", "SQL"]);
  });
});
