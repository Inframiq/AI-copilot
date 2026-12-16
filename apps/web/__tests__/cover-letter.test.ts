import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { letterFileName, letterSource, printedName, wordingOf } from "@/lib/cover-letter";
import type { JDDetails } from "@career-copilot/types";

const details = (x: Partial<JDDetails>) => ({ resume_id: null, resume_title: null, ...x }) as JDDetails;

describe("cover letters", () => {
  it("offers a wording for each way the writer has, cut where it cuts", () => {
    expect([0, 29, 30, 50, 70, 71, 100].map(wordingOf)).toEqual([20, 20, 50, 50, 50, 80, 80]);
    const writer = readFileSync(join(process.cwd(), "../api/app/services/tailoring.py"), "utf8");
    const fn = writer.slice(writer.indexOf("def _build_cover_letter_system"), writer.indexOf("async def write_cover_letter"));
    expect(fn).toContain("humanize_level < 30");
    expect(fn).toContain("humanize_level > 70");
  });

  it("writes from the job's own resume before the master", () => {
    const title = (id: string) => `T ${id}`;
    expect(letterSource(details({ resume_id: "r2", resume_saved: true }), "m", title)).toEqual({ id: "r2", title: "T r2", kind: "tailored" });
    expect(letterSource(details({ resume_id: "r2" }), "m", title)?.kind).toBe("job");
    expect(letterSource(undefined, "m", title)).toEqual({ id: "m", title: "T m", kind: "master" });
    expect(letterSource(undefined, null, title)).toBeNull();
  });

  it("prints the name as the PDF does", () => {
    expect(printedName("bharath kundrapu")).toBe("Bharath Kundrapu");
    expect(printedName("BHARATH KUNDRAPU")).toBe("Bharath Kundrapu");
    expect(printedName("BK Rao")).toBe("BK Rao");
    expect(printedName("Ian McDonald-o'brien")).toBe("Ian McDonald-O'Brien");
  });

  it("names the file after the person", () => {
    expect(letterFileName("Asha  Rao, Jr.")).toBe("Asha-Rao-Jr-Cover-Letter.pdf");
    expect(letterFileName(null)).toBe("Cover-Letter.pdf");
  });
});
