import { describe, it, expect } from "vitest";
import { autoSelectSkillDecisions, resumeText, shownInText, skillsToConfirm, type SkillCandidate } from "@/lib/auto-select-skills";

describe("shownInText", () => {
  it("finds a skill's words whole and in order", () => {
    expect(shownInText("Node.js", "Built the API on Node.js and Postgres.")).toBe(true);
    expect(shownInText("CI/CD", "Owned end-to-end CI/CD pipelines.")).toBe(true);
    expect(shownInText("REST API", "Designed REST APIs for billing.")).toBe(true);
    expect(shownInText("Machine Learning", "Applied machine-learning models.")).toBe(true);
    expect(shownInText("Python (Advanced)", "Wrote Python services.")).toBe(true);
  });

  it("does not take part of a word or the words out of order", () => {
    expect(shownInText("Java", "Wrote JavaScript.")).toBe(false);
    expect(shownInText("Data Science", "Science of data.")).toBe(false);
    expect(shownInText("SQL", "Used PostgreSQL.")).toBe(false);
  });

  it("needs a one- or two-letter skill as written", () => {
    expect(shownInText("Go", "Wrote services in Go.")).toBe(true);
    expect(shownInText("Go", "Owned the go to market plan.")).toBe(false);
    expect(shownInText("R", "Analysed churn in R and SQL.")).toBe(true);
    expect(shownInText("R", "Led R&D work.")).toBe(false);
    expect(shownInText("C", "Wrote C++ drivers.")).toBe(false);
    expect(shownInText("C#", "Built C# services.")).toBe(true);
  });
});

describe("resumeText", () => {
  it("reads every line but the skills list and contact", () => {
    const text = resumeText({
      contact: { name: "Jane", email: "docker@x.com" },
      summary: "Engineer.",
      skills: ["Terraform"],
      experience: [{ title: "Engineer", company: "Acme", bullets: ["Ran Kubernetes."] }],
      education: [],
    } as never);
    expect(text).toContain("Ran Kubernetes.");
    expect(text).not.toContain("Terraform");
    expect(text).not.toContain("docker@x.com");
  });
});

describe("autoSelectSkillDecisions", () => {
  const c = (name: string, live: number, vouched = false): SkillCandidate => ({
    name, key: `fix:${name}`, live, delta: live,
    fix: { id: name, type: "skill", gap: name, importance: "high", grounded: true, text: name, score_delta: live, default_accept: vouched } as never,
  });

  it("keeps the job's skills, adds backed gains biggest first, then the rest, within the cap", () => {
    const out = autoSelectSkillDecisions({
      original: ["Python", "Excel", "Cooking"],
      matched: ["Python"],
      candidates: [c("Docker", 2, true), c("Kubernetes", 5), c("Terraform", 9), c("Helm", 0, true)],
      decisions: {},
      text: "Ran Kubernetes clusters.",
      cap: 4,
    });
    expect(out).toEqual({
      "skill_keep:Python": "accept",
      "fix:Kubernetes": "accept",
      "fix:Docker": "accept",
      "skill_keep:Excel": "accept",
      "skill_keep:Cooking": "reject", // no room left
      "fix:Terraform": "reject", // nothing backs it
      "fix:Helm": "reject", // gains nothing
    });
  });

  it("never trades a skill the job asks for for an addition", () => {
    const out = autoSelectSkillDecisions({
      original: ["Python", "SQL"], matched: ["Python", "SQL"],
      candidates: [c("Docker", 9, true)], decisions: {}, text: "", cap: 2,
    });
    expect(out["fix:Docker"]).toBe("reject");
    expect(out["skill_keep:SQL"]).toBe("accept");
  });

  it("adds a skill nothing backs only when confirmed, and never one declined", () => {
    const base = {
      original: ["Python"], matched: ["Python"], decisions: {}, text: "Ran Kubernetes.",
      candidates: [c("Terraform", 9), c("Kubernetes", 5)],
    };
    expect(autoSelectSkillDecisions({ ...base, confirmed: new Set(["fix:Terraform"]) })["fix:Terraform"]).toBe("accept");
    expect(autoSelectSkillDecisions({ ...base, declined: new Set(["fix:Kubernetes"]) })["fix:Kubernetes"]).toBe("reject");
  });
});

describe("skillsToConfirm", () => {
  const c = (name: string, live: number, vouched = false): SkillCandidate => ({
    name, key: `fix:${name}`, live, delta: live,
    fix: { id: name, type: "skill", gap: name, importance: "high", grounded: true, text: name, score_delta: live, default_accept: vouched } as never,
  });
  it("lists the unbacked gains, biggest first, suggesting those that fit", () => {
    const out = skillsToConfirm({
      original: ["Python", "SQL"], matched: ["Python", "SQL"], decisions: {}, text: "Ran Kubernetes.", cap: 4,
      candidates: [c("Docker", 2, true), c("Helm", 1), c("Kubernetes", 5), c("Terraform", 3), c("Ansible", 0)],
    });
    expect(out.skills.map((s) => s.name)).toEqual(["Terraform", "Helm"]);
    // Python, SQL, Kubernetes (the text shows it), then Terraform: its gain
    // beats Docker's for the last of the 4 places, as Add strongest first.
    expect(out.picked).toEqual(["fix:Terraform"]);
  });
});
