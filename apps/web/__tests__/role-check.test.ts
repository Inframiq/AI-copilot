import { describe, it, expect } from "vitest";
import type { ResumeContent } from "@career-copilot/types";
import { roleChecked, roleChecks, withoutRoleCheck } from "../lib/role-check";
import { profileToResumeContent, resumeContentToCareerProfileInput } from "../lib/career-profile-client";

const job = (title: string, check?: boolean) => ({
  company: "Acme", title, start: "Jan 2020", end: "Dec 2022", bullets: ["Ran it."],
  ...(check ? { title_check: true } : {}),
});
const content = (...experience: ReturnType<typeof job>[]) => ({ contact: { name: "A", email: "a@x.com" }, experience }) as unknown as ResumeContent;

describe("role checks", () => {
  it("lists the marked roles that have text", () => {
    expect(roleChecks(content(job("Engineer"), job("Manager", true), job("", true)))).toEqual(["experience.1.title"]);
    expect(roleChecks(null)).toEqual([]);
  });

  it("clears the mark on the role at the path only", () => {
    const c = content(job("Manager", true), job("Lead", true));
    const next = roleChecked(c, "experience.0.title");
    expect(next.experience[0]).not.toHaveProperty("title_check");
    expect(next.experience[1].title_check).toBe(true);
    // Nothing else changes, and nothing to clear gives the same object.
    expect(next.experience[0].title).toBe("Manager");
    expect(roleChecked(next, "experience.0.title")).toBe(next);
    expect(roleChecked(c, "experience.0.company")).toBe(c);
  });

  it("clears a Profile entry's mark", () => {
    expect(withoutRoleCheck({ title: "Lead", titleCheck: true })).toEqual({ title: "Lead" });
    const entry: { title: string; titleCheck?: boolean } = { title: "Lead" };
    expect(withoutRoleCheck(entry)).toBe(entry);
  });

  it("travels from the upload to the Profile and back to the résumé", () => {
    const profile = resumeContentToCareerProfileInput(content(job("Manager", true), job("Engineer")), null);
    expect(profile.experience.map((e) => e.titleCheck)).toEqual([true, undefined]);
    const back = profileToResumeContent(profile);
    expect(back.experience[0].title_check).toBe(true);
    expect(back.experience[1]).not.toHaveProperty("title_check");
  });

  it("is not carried onto a role emptied in the Profile", () => {
    const profile = resumeContentToCareerProfileInput(content(job("Manager", true)), null);
    profile.experience[0].title = "";
    expect(profileToResumeContent(profile).experience[0]).not.toHaveProperty("title_check");
  });
});
