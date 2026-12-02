import { describe, it, expect } from "vitest";
import type { ResumeContent } from "@career-copilot/types";
import { writeSkillGroup } from "../lib/skill-groups";

const content = {
  contact: { name: "Jane", email: "j@x.com" }, experience: [], education: [],
  skills: ["Power BI", "SQL", "DMAIC", "Python"],
  skill_groups: [{ name: "Tools", skills: ["Power BI", "SQL"] }, { name: "Process", skills: ["DMAIC"] }],
} as ResumeContent;

describe("writeSkillGroup", () => {
  it("changes the line in the group and in the list, in place", () => {
    const next = writeSkillGroup(content, "skill_groups.0.skills", ["Power BI", "Excel"])!;
    expect(next.skills).toEqual(["Power BI", "Excel", "DMAIC", "Python"]);
    expect(next.skill_groups![0].skills).toEqual(["Power BI", "Excel"]);
    expect(content.skills).toEqual(["Power BI", "SQL", "DMAIC", "Python"]);
  });

  it("empties a group without touching the others", () => {
    expect(writeSkillGroup(content, "skill_groups.1.skills", [])!.skills).toEqual(["Power BI", "SQL", "Python"]);
  });

  it("edits the line of skills no group holds", () => {
    const next = writeSkillGroup(content, "skill_groups.other.skills", ["Python", "Go"])!;
    expect(next.skills).toEqual(["Power BI", "SQL", "DMAIC", "Python", "Go"]);
    expect(next.skill_groups).toEqual(content.skill_groups);
  });

  it("keeps a skill typed into two lines once", () => {
    const next = writeSkillGroup(content, "skill_groups.1.skills", ["DMAIC", "sql", "SQL"])!;
    expect(next.skills.filter((s) => s.toLowerCase() === "sql")).toHaveLength(1);
  });

  it("leaves every other path alone", () => {
    expect(writeSkillGroup(content, "skills", ["Go"])).toBeNull();
    expect(writeSkillGroup({ ...content, skill_groups: undefined }, "skill_groups.0.skills", ["Go"])).toBeNull();
    expect(writeSkillGroup(content, "skill_groups.9.skills", [])!.skills).toEqual(content.skills);
  });
});
