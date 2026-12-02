import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResumeContent } from "@career-copilot/types";

const { writeSummary } = vi.hoisted(() => ({ writeSummary: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiClient: { writeSummary } }));

import { writeMissingSummary } from "../lib/missing-summary";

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
