import { describe, it, expect } from "vitest";
import { editEntryField, editField, entryPath, isBlankText, readField, removeEntry, restoreEntry, writeField } from "../lib/field-path";
import type { ResumeContent } from "@career-copilot/types";

const CONTENT = {
  contact: { name: "Jane", email: "jane@example.com" },
  summary: "A summary.",
  experience: [
    { company: "Acme", title: "Engineer", start: "2020", bullets: ["First", "Second"] },
  ],
  education: [{ institution: "State", degree: "BS", year: "2019" }],
  skills: ["Python", "Go"],
} as unknown as ResumeContent;

describe("readField", () => {
  it("reads a top-level string", () => {
    expect(readField(CONTENT, "summary")).toBe("A summary.");
  });
  it("reads a nested object field", () => {
    expect(readField(CONTENT, "contact.email")).toBe("jane@example.com");
  });
  it("reads an array element", () => {
    expect(readField(CONTENT, "skills.1")).toBe("Go");
  });
  it("reads a nested array element", () => {
    expect(readField(CONTENT, "experience.0.bullets.1")).toBe("Second");
  });
  it("returns undefined for a path that does not exist", () => {
    expect(readField(CONTENT, "experience.9.bullets.0")).toBeUndefined();
  });
  it("returns undefined for a malformed path", () => {
    expect(readField(CONTENT, "")).toBeUndefined();
  });
});

describe("editField", () => {
  const FULL = {
    ...CONTENT,
    experience: [{
      ...CONTENT.experience[0],
      projects: [{ name: "Hub", bullets: ["One", "Two"] }],
    }],
    awards: ["Spot Award", "Dean's List"],
    languages: [{ name: "Hindi", level: "Native" }, { name: "English", level: "" }],
  } as unknown as ResumeContent;

  it("removes a point that was emptied, and leaves the others in order", () => {
    expect(editField(FULL, "experience.0.bullets.0", "").experience[0].bullets).toEqual(["Second"]);
    expect(editField(FULL, "experience.0.projects.0.bullets.1", "").experience[0].projects![0].bullets).toEqual(["One"]);
    expect(editField(FULL, "awards.0", "").awards).toEqual(["Dean's List"]);
    expect(editField(FULL, "languages.0.name", "").languages).toEqual([{ name: "English", level: "" }]);
    expect(FULL.experience[0].bullets).toEqual(["First", "Second"]);
  });
  it.each([" ", "\u00a0", "\n", "\u200b", "<b></b>", "<b> </b>\u00a0"])("counts %j as emptied", (left) => {
    expect(isBlankText(left)).toBe(true);
    expect(editField(FULL, "experience.0.bullets.1", left).experience[0].bullets).toEqual(["First"]);
  });
  it("keeps a point with any text", () => {
    expect(editField(FULL, "experience.0.bullets.1", "<b>x</b>").experience[0].bullets).toEqual(["First", "<b>x</b>"]);
    expect(isBlankText("0")).toBe(false);
  });
  it("blanks a field that isn't in a list, and ignores a stale path", () => {
    expect(editField(FULL, "summary", "\u00a0").summary).toBe("");
    expect(editField(FULL, "experience.0.title", "").experience).toHaveLength(1);
    expect(editField(FULL, "languages.0.level", "").languages![0]).toEqual({ name: "Hindi", level: "" });
    expect(editField(FULL, "experience.0.bullets.9", "")).toEqual(FULL);
    expect(editField(FULL, "experience.9.bullets.0", "")).toEqual(FULL);
    expect(editField(FULL, "", "")).toEqual(FULL);
  });
  it("leaves a joined list to its own split", () => {
    expect(editField(FULL, "skills", ["Go"]).skills).toEqual(["Go"]);
  });
});

describe("writeField", () => {
  it("writes a top-level string", () => {
    expect(writeField(CONTENT, "summary", "New").summary).toBe("New");
  });
  it("writes a nested object field", () => {
    expect(writeField(CONTENT, "contact.email", "new@x.com").contact.email).toBe("new@x.com");
  });
  it("writes a nested array element", () => {
    const out = writeField(CONTENT, "experience.0.bullets.1", "Rewritten");
    expect(out.experience[0].bullets[1]).toBe("Rewritten");
  });
  it("does not mutate the input", () => {
    writeField(CONTENT, "summary", "New");
    expect(CONTENT.summary).toBe("A summary.");
  });
  it("leaves siblings untouched", () => {
    const out = writeField(CONTENT, "experience.0.bullets.0", "Changed");
    expect(out.experience[0].bullets[1]).toBe("Second");
    expect(out.contact.name).toBe("Jane");
  });
  it("returns the content unchanged for a path that does not exist", () => {
    // A stale data-field from an older render must never corrupt the resume.
    expect(writeField(CONTENT, "experience.9.bullets.0", "Nope")).toEqual(CONTENT);
  });
  it("returns the content unchanged for a malformed path", () => {
    expect(writeField(CONTENT, "", "Nope")).toEqual(CONTENT);
  });
  it("never invents structure for a key that is absent", () => {
    expect(writeField(CONTENT, "contact.nickname", "Janey")).toEqual(CONTENT);
  });
});

describe("entries", () => {
  const DOC = {
    contact: { name: "Jane" },
    experience: [
      { company: "Acme", title: "Engineer", start: "Jun 2020", end: "Present", bullets: ["First"] },
      { company: "", title: "", start: "Jan 2019", end: "May 2020", bullets: [], projects: [{ client: "Bank", start: "Jan 2019", bullets: [] }] },
    ],
    projects: [{ name: "Ledger", bullets: ["Wrote it."] }],
    education: [{ institution: "State", degree: "BS", year: "" }, { institution: "", degree: "XII", year: "" }],
    skills: ["Go"],
  } as unknown as ResumeContent;

  it("knows which entry a field belongs to", () => {
    expect(entryPath("education.1.degree")).toBe("education.1");
    expect(entryPath("experience.10.bullets.2")).toBe("experience.10");
    expect(entryPath("experience.0.projects.12.bullets.1")).toBe("experience.0.projects.12");
    for (const none of ["summary", "awards.0", "languages.0.name", "contact.email", "education", "education.1"]) {
      expect(entryPath(none)).toBeUndefined();
    }
  });

  it("removes an entry when the last of its text goes, and keeps it while any is left", () => {
    expect(editEntryField(DOC, "education.0.degree", "").content.education).toHaveLength(2);
    const out = editEntryField(DOC, "education.1.degree", "\u00a0");
    expect(out.content.education).toEqual([DOC.education[0]]);
    expect(out.removed).toEqual({ path: "education.1", entry: DOC.education[1] });
  });

  it("takes a job left with dates alone, with the project that was its last text", () => {
    const out = editEntryField(DOC, "experience.1.projects.0.client", "");
    expect(out.content.experience).toEqual([DOC.experience[0]]);
    expect(out.removed).toEqual({ path: "experience.1", entry: DOC.experience[1] });
  });

  it("takes a project with its last point", () => {
    const only = { ...DOC, projects: [{ name: "", bullets: ["Wrote it."] }] } as unknown as ResumeContent;
    expect(editEntryField(only, "projects.0.bullets.0", "").content.projects).toEqual([]);
  });

  it("removes nothing on any other edit", () => {
    const blank = { ...DOC, education: [{ degree: "", institution: "" }] } as unknown as ResumeContent;
    expect(editEntryField(blank, "education.0.degree", "BS").content.education).toEqual([{ degree: "BS", institution: "" }]);
    expect(editEntryField(DOC, "summary", "").removed).toBeUndefined();
    expect(editEntryField(DOC, "skills", ["Go"]).removed).toBeUndefined();
    expect(editEntryField(DOC, "education.9.degree", "").content).toEqual(DOC);
  });

  it("removes an entry on request, and puts it back where it was with later edits kept", () => {
    const { content, removed } = removeEntry(DOC, "education.0");
    expect(content.education).toEqual([DOC.education[1]]);
    const edited = writeField(content, "education.0.degree", "Class XII");
    const back = restoreEntry(edited, removed!);
    expect(back.education.map((e) => e.degree)).toEqual(["BS", "Class XII"]);
    expect(restoreEntry(removeEntry(DOC, "experience.1.projects.0").content, removeEntry(DOC, "experience.1.projects.0").removed!)).toEqual(DOC);
  });

  it("ignores a path that isn't an entry, or is stale", () => {
    for (const path of ["education.9", "skills.0", "education", "experience.0.bullets.0", ""]) {
      expect(removeEntry(DOC, path)).toEqual({ content: DOC });
    }
  });
});
