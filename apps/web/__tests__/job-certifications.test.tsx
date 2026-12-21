// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResumeContent } from "@career-copilot/types";
import { ContextRail } from "@/components/builder/ContextRail";
import { CertificationGroup } from "@/components/jd/MatchVerdict";
import { CertificationsCard } from "@/components/studio/review/CertificationsCard";
import { ScoreBreakdown } from "@/components/studio/review/ScoreRail";
import { certKey, splitCertifications } from "@/lib/job-certifications";
import { buildMergedContent, scoreSteps, useTailoringStore } from "@/stores/tailoring-store";

// A job naming Security+ and CEH listed them as skills (2026-12-22).
describe("a job's certifications", () => {
  beforeEach(() => useTailoringStore.getState().resetStore());
  afterEach(cleanup);

  it("are split from its skills, and nothing is lost", () => {
    expect(splitCertifications(["Nmap", "CEH", "SIEM"], ["CEH"])).toEqual({ skills: ["Nmap", "SIEM"], certifications: ["CEH"] });
    // An older API says nothing about them.
    expect(splitCertifications(["Nmap", "CEH"], undefined)).toEqual({ skills: ["Nmap", "CEH"], certifications: [] });
  });

  it("show which the resume has, and offer an action only on the others", () => {
    const action = vi.fn((name: string) => <button type="button">{`Learn ${name}`}</button>);
    render(<CertificationGroup held={["eJPT"]} missing={["CEH"]} action={action} />);
    expect(screen.getByRole("heading", { name: /Certifications/ }).textContent).toContain("1 of 2 on the resume");
    const [held, missing] = screen.getAllByRole("listitem");
    expect(held.textContent).toBe("eJPT (on the resume)");
    expect(within(missing).getByRole("button", { name: "Learn CEH" })).toBeTruthy();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("show nothing for a job without any", () => {
    expect(render(<CertificationGroup held={[]} missing={[]} />).container.innerHTML).toBe("");
  });

  it("are never suggested as something to work into the resume", () => {
    useTailoringStore.getState().setJd("jd-1", "A job");
    useTailoringStore.getState().setAnalysisResults({
      resumeId: "r1", atsScore: 40, matchedSkills: ["Nmap"], missingSkills: ["CEH", "SIEM"], certifications: ["CEH"], companyKeywords: [],
    });
    render(<ContextRail />);
    expect(screen.getByText("SIEM")).toBeTruthy();
    expect(screen.queryByText("CEH")).toBeNull();
  });

  it("belong to their job: another one starts without them", () => {
    const s = () => useTailoringStore.getState();
    s().setJd("jd-1", "A job");
    s().setAnalysisResults({ resumeId: "r1", atsScore: 40, matchedSkills: [], missingSkills: ["CEH"], certifications: ["CEH"], companyKeywords: [] });
    expect(s().profileAnalysis?.certifications).toEqual(["CEH"]);
    s().setJd("jd-2", "Another job");
    expect(s().certifications).toEqual([]);
  });

  const RESUME = {
    contact: { name: "A" }, summary: "", experience: [], education: [], skills: ["Nmap"], certifications: ["eJPT - INE Security"],
  } as unknown as ResumeContent;

  it("start off in the review, and switch on only by the person's own tap", () => {
    const onDecide = vi.fn();
    render(<CertificationsCard held={["eJPT"]} missing={["CEH"]} decisions={{}} onDecide={onDecide} />);
    const ceh = screen.getByRole("switch", { name: "Add CEH, a certification I hold" });
    expect(ceh.getAttribute("aria-checked")).toBe("false");
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    fireEvent.click(ceh);
    expect(onDecide).toHaveBeenCalledWith("cert_add:CEH", "accept");
  });

  it("go under Certifications when added, never Skills", () => {
    const merge = (d: Record<string, "accept" | "reject">) => buildMergedContent(RESUME, RESUME, d, []);
    expect(merge({}).certifications).toEqual(["eJPT - INE Security"]);
    expect(merge({ [certKey("CEH")]: "reject" }).certifications).toEqual(["eJPT - INE Security"]);
    const added = merge({ [certKey("CEH")]: "accept" });
    expect(added.certifications).toEqual(["eJPT - INE Security", "CEH"]);
    expect(added.skills).toEqual(["Nmap"]);
    expect(RESUME.certifications).toHaveLength(1);
  });

  it("count in the score's steps, so the parts still add up to it", () => {
    const steps = scoreSteps(RESUME, RESUME, { [certKey("CEH")]: "accept" }, [], [], {}, { points: [], destinations: {} });
    expect(steps[0].content.certifications).toEqual(["eJPT - INE Security"]);
    expect(steps.at(-1)!.content.certifications).toContain("CEH");
  });

  it("are named in the score's breakdown only once one is added", () => {
    const rows = [{ key: "skills" as const, delta: 2 }];
    const { rerender } = render(<ScoreBreakdown rows={rows} />);
    expect(screen.getByLabelText("Where the points come from").textContent).toBe("Skills+2.0");
    useTailoringStore.setState({ bulletDecisions: { [certKey("CEH")]: "accept" } });
    rerender(<ScoreBreakdown rows={rows} />);
    expect(screen.getByLabelText("Where the points come from").textContent).toBe("Skills and certifications+2.0");
  });
});
