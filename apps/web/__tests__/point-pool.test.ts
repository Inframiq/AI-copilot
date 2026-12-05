import { describe, it, expect } from "vitest";
import { pointPool, sectionAt, withChosenPoints } from "@/lib/point-pool";
import type { AtsFix } from "@/lib/api-client";

const base = { contact: { name: "J" }, education: [], skills: [] };
const resume = {
  ...base,
  experience: [
    { company: "Acme", title: "Engineer", start: "2020", bullets: ["Led the deploy rework.", "Mentored two juniors."],
      projects: [{ name: "Pay", bullets: ["Shipped Pay."] }] },
    { company: "Beta", title: "Analyst", start: "2018", bullets: ["Wrote reports."] },
  ],
  projects: [{ name: "Site", bullets: ["Built the site."] }],
} as never;

const fix = (id: string, text: string, idx: number): AtsFix =>
  ({ id, type: "bullet", gap: "Kubernetes", importance: "high", grounded: false, text, experience_index: idx,
     score_delta: 2, default_accept: false }) as AtsFix;

describe("sectionAt", () => {
  it("reads a job, a job's project and a project, with their limits", () => {
    expect(sectionAt(resume, "experience.0")).toMatchObject({ kind: "role", label: "Engineer · Acme", max: 7 });
    expect(sectionAt(resume, "experience.0.projects.0")).toMatchObject({ kind: "project", label: "Pay", max: 4 });
    expect(sectionAt(resume, "projects.0")).toMatchObject({ kind: "project", bullets: ["Built the site."] });
    expect(sectionAt(resume, "education.0")).toBeNull();
    expect(sectionAt(resume, "experience.9")).toBeNull();
  });
});

describe("pointPool", () => {
  const profile = {
    ...base,
    // Another order than the résumé's: matched by company and role.
    experience: [
      { company: "Beta", title: "Analyst", bullets: ["Wrote reports.", "Cut report time by half."] },
      { company: "acme ", title: "Engineer", bullets: ["Led the deploy rework.", "Ran the on-call rota."],
        projects: [{ name: "Pay", bullets: ["Shipped Pay.", "Cut Pay's latency."] }] },
    ],
    projects: [{ name: "Site", bullets: ["Built the site.", "Wrote the site's tests."] }],
  } as never;
  const original = {
    ...base,
    experience: [{ company: "Acme", title: "Engineer", bullets: ["Did the deploy rework.", "Ran the on-call rota."] }],
  } as never;
  const run = {
    tailored_content: { ...base, experience: [{ company: "Beta", title: "Analyst" }, { company: "Acme", title: "Engineer" }] } as never,
    ats_fixes: [
      fix("bullet:k8s", "Ran Kubernetes clusters.", 1),
      fix("bullet:sql", "Tuned SQL queries.", 0),
      fix("bullet:dup", "Led the deploy rework.", 1),
      { ...fix("headline", "Platform Engineer", 1), type: "headline" } as AtsFix,
    ],
  };

  it("lists the job's own other points, its original wording and its AI suggestions, without repeats", () => {
    const pool = pointPool(resume, "experience.0", { profile, original, run })!;
    expect(pool.onResume).toEqual(["Led the deploy rework.", "Mentored two juniors."]);
    expect(pool.yours).toEqual([
      { text: "Ran the on-call rota.", from: "profile" },
      { text: "Did the deploy rework.", from: "original" },
    ]);
    // The run's role 1 is Acme there; role 0 (Beta) keeps its own.
    expect(pool.ai.map((f) => f.id)).toEqual(["bullet:k8s"]);
  });

  it("keeps every section to its own points", () => {
    expect(pointPool(resume, "experience.1", { profile, original, run })!.yours.map((p) => p.text)).toEqual(["Cut report time by half."]);
    expect(pointPool(resume, "experience.1", { profile, original, run })!.ai.map((f) => f.id)).toEqual(["bullet:sql"]);
    const pay = pointPool(resume, "experience.0.projects.0", { profile, original, run })!;
    expect(pay.yours.map((p) => p.text)).toEqual(["Cut Pay's latency."]);
    expect(pay.ai).toEqual([]);
    expect(pointPool(resume, "projects.0", { profile })!.yours.map((p) => p.text)).toEqual(["Wrote the site's tests."]);
  });

  it("drops a point that differs only by typography", () => {
    const curly = { ...base, experience: [{ company: "Acme", title: "Engineer", bullets: ["Led the deploy rework.", "Mentored two juniors—fast."] }] } as never;
    const pool = pointPool({ ...(resume as object), experience: [{ company: "Acme", title: "Engineer", bullets: ["Mentored two juniors - fast."] }] } as never,
      "experience.0", { profile: curly })!;
    expect(pool.yours.map((p) => p.text)).toEqual(["Led the deploy rework."]);
  });

  it("works with nothing else loaded", () => {
    expect(pointPool(resume, "experience.0", {})).toMatchObject({ yours: [], ai: [] });
  });
});

describe("withChosenPoints", () => {
  it("puts a new point in the place of the one taken off, in that section only", () => {
    const out = withChosenPoints(resume, "experience.0", ["Ran Kubernetes clusters.", "Mentored two juniors."]) as never as {
      experience: { bullets: string[]; projects?: { bullets: string[] }[] }[];
    };
    expect(out.experience[0].bullets).toEqual(["Ran Kubernetes clusters.", "Mentored two juniors."]);
    expect(out.experience[0].projects![0].bullets).toEqual(["Shipped Pay."]);
    expect(out.experience[1].bullets).toEqual(["Wrote reports."]);
  });

  it("adds points beyond the ones taken off after the rest", () => {
    const out = withChosenPoints(resume, "experience.0", ["Mentored two juniors.", "A.", "B."]) as never as {
      experience: { bullets: string[] }[];
    };
    expect(out.experience[0].bullets).toEqual(["A.", "Mentored two juniors.", "B."]);
  });

  it("writes a job's project and a project", () => {
    const pay = withChosenPoints(resume, "experience.0.projects.0", ["Cut Pay's latency."]) as never as {
      experience: { bullets: string[]; projects: { bullets: string[] }[] }[];
    };
    expect(pay.experience[0].projects[0].bullets).toEqual(["Cut Pay's latency."]);
    expect(pay.experience[0].bullets).toEqual(["Led the deploy rework.", "Mentored two juniors."]);
    const site = withChosenPoints(resume, "projects.0", []) as never as { projects: { bullets: string[] }[] };
    expect(site.projects[0].bullets).toEqual([]);
  });
});
