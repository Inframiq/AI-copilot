// The line under the Dashboard's greeting: one real next step, or nothing.
import { describe, it, expect } from "vitest";
import type { JobDescription, PrepQuestionWithJdOut } from "@career-copilot/types";
import { isActive, nextStep } from "@/lib/next-step";

const jd = (id: string, status: string, day: number, tailored: string | null = null) =>
  ({ id, title: `Job ${id}`, status, created_at: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`, tailored_resume_id: tailored }) as unknown as JobDescription;
const q = (jd_id: string, practiced_at: string | null = null) => ({ jd_id, practiced_at }) as unknown as PrepQuestionWithJdOut;

describe("nextStep", () => {
  it("starts with a job when there is none", () => {
    expect(nextStep([], [])).toMatchObject({ href: "/jd" });
  });

  it("puts a job being interviewed for first, however old", () => {
    const step = nextStep([jd("a", "not_applied", 9), jd("b", "interview", 1, "r1")], [q("b"), q("b"), q("b", "2026-12-02")]);
    expect(step).toEqual({ text: "2 interview questions to practice for Job b", href: "/interview?jd=b" });
  });

  it("then takes the newest open job: tailor, practice, apply", () => {
    expect(nextStep([jd("a", "not_applied", 9)], [])?.text).toBe("tailor a résumé for Job a");
    expect(nextStep([jd("a", "not_applied", 9, "r1")], [q("a")])?.text).toBe("1 interview question to practice for Job a");
    expect(nextStep([jd("a", "not_applied", 9, "r1")], [])?.text).toBe("apply for Job a, its résumé is ready");
  });

  it("says nothing about older or finished jobs", () => {
    expect(nextStep([jd("a", "applied", 9, "r1"), jd("b", "not_applied", 1)], [])).toBeNull();
    expect(nextStep([jd("a", "rejected", 9), jd("b", "accepted", 8)], [q("a")])).toBeNull();
  });
});

describe("isActive", () => {
  it("is a job applied for and not yet decided", () => {
    const active = ["not_applied", "applied", "interview", "final_round", "offer", "accepted", "rejected"].filter((s) =>
      isActive({ status: s as JobDescription["status"] }),
    );
    expect(active).toEqual(["applied", "interview", "final_round", "offer"]);
  });
});
