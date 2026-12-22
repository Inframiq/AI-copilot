import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResumeContent } from "@career-copilot/types";

const { writeSummary } = vi.hoisted(() => ({ writeSummary: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiClient: { writeSummary } }));

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { READ_RESUME_CREDITS, UPLOAD_COST, summaryWillBeWritten, writeMissingSummary } from "../lib/missing-summary";

const content = {
  contact: { name: "Jane", email: "j@x.com" }, skills: [], education: [],
  experience: [{ company: "Acme", title: "Engineer", start: "2020", bullets: ["Built it"] }],
} as ResumeContent;

beforeEach(() => {
  writeSummary.mockReset();
  writeSummary.mockResolvedValue({ summary: "Engineer at Acme.", problems: [] });
});

describe("writeMissingSummary", () => {
  it("writes one with the same writer, held to its facts", async () => {
    expect(await writeMissingSummary("a", content)).toBe("Engineer at Acme.");
    expect(writeSummary).toHaveBeenCalledWith(content, undefined, undefined, true);
  });

  it("asks once: a summary cleared after stays cleared, and nothing is charged again", async () => {
    await writeMissingSummary("b", content);
    expect(await writeMissingSummary("b", content)).toBeNull();
    expect(writeSummary).toHaveBeenCalledTimes(1);
  });

  it("leaves a summary that is there, and an empty résumé, alone", async () => {
    expect(await writeMissingSummary("c", { ...content, summary: "Mine." })).toBeNull();
    expect(await writeMissingSummary("d", { ...content, experience: [] })).toBeNull();
    expect(writeSummary).not.toHaveBeenCalled();
  });

  it("never stops what the user was doing", async () => {
    writeSummary.mockRejectedValue(new Error("Out of credits"));
    expect(await writeMissingSummary("e", content)).toBeNull();
  });
});

describe("the cost is shown before it is charged", () => {
  it("says a summary will be written exactly when one would be", async () => {
    expect(summaryWillBeWritten("f", content)).toBe(true);
    await writeMissingSummary("f", content);
    expect(summaryWillBeWritten("f", content)).toBe(false);
    expect(summaryWillBeWritten("g", { ...content, summary: "Mine." })).toBe(false);
    expect(summaryWillBeWritten("h", { ...content, experience: [] })).toBe(false);
  });

  it("an upload says what the server charges for reading and for a summary", () => {
    const credits = readFileSync(join(process.cwd(), "../api/app/core/credits.py"), "utf8");
    expect(Number(/"parse_resume": (\d+)/.exec(credits)?.[1])).toBe(READ_RESUME_CREDITS);
    expect(UPLOAD_COST).toBe("Reading: 1 credit. Missing summary: 3 more.");
  });

  // Every page that can spend the credits carries the notice; a new one has
  // to be listed here with its own.
  const PAGES: Record<string, string[]> = {
    // Passed on to the tailor popup and the report, beside their buttons.
    "app/(app)/improve/page.tsx": ["credits. ${UPLOAD_COST}`"],
    "app/(app)/ats-check/page.tsx": ["? UPLOAD_COST : null", "uploadCost={uploadCost}", "editCost={uploadCost}"],
    "app/(app)/jd/page.tsx": ["{UPLOAD_COST}"],
    "app/(app)/onboarding/page.tsx": ["{UPLOAD_COST}"],
    "app/(app)/profile/page.tsx": ["{UPLOAD_COST}", "<SummaryCostNote"],
    "components/resume/NewResume.tsx": ["{UPLOAD_COST}", "<SummaryCostNote"],
    "app/(builder)/studio/[resumeId]/preview/page.tsx": ["<SummaryCostNote"],
  };

  it.each(Object.entries(PAGES))("%s shows it", (file, needs) => {
    const text = readFileSync(join(process.cwd(), file), "utf8");
    for (const n of needs) expect(text).toContain(n);
  });

  it("nothing else uploads a résumé or writes a missing summary", () => {
    const callers = ["app", "components", "stores"].flatMap((dir) =>
      readdirSync(join(process.cwd(), dir), { recursive: true, encoding: "utf8" })
        .map((f) => `${dir}/${f.replaceAll("\\", "/")}`)
        .filter((f) => /\.tsx?$/.test(f))
        .filter((f) => /(parseResumeFile|readResumeFile|writeMissingSummary)\(/.test(
          readFileSync(join(process.cwd(), f), "utf8"))));
    expect(callers.sort()).toEqual(Object.keys(PAGES).sort());
  });
});
