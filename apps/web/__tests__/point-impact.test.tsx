// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { bestAiPicks, coveredItems, impactTiers, pointWeight, shortLabel, strongestFirst } from "@/lib/point-impact";
import { formatScore, signedScore, ScoreRail, type ScoreRailProps } from "@/components/studio/review/ScoreRail";
import { autoSelectDecisions, unconfirmedAi } from "@/components/studio/review/PointsLedger";
import type { AtsFix, PointTarget } from "@/lib/api-client";

// The user's rule for the JD match score rework: no "+N pts" per point; a
// point shows how much the job weighs what it targets, every kept point
// moves the score, and a higher-impact one moves it more.

const t = (term: string, weight: number, importance: PointTarget["importance"] = "medium"): PointTarget => ({
  term, key: term.toLowerCase(), importance, weight,
});

const TARGETS: Record<string, PointTarget[]> = {
  a: [t("Spark", 1.5, "high"), t("build pipelines", 0.75, "high")], // 2.25
  b: [t("Excel", 0.5, "low")],                                       // 0.5
  c: [t("Spark", 1.5, "high")],                                       // 1.5
  d: [],                                                              // names nothing scored
};

describe("pointWeight and impactTiers", () => {
  it("adds up a point's job items", () => {
    expect(pointWeight(TARGETS.a)).toBe(2.25);
    expect(pointWeight(undefined)).toBe(0);
  });

  it("rates each point against the strongest point of the run", () => {
    expect(impactTiers(TARGETS)).toEqual({ a: 3, b: 1, c: 3, d: 1 });
    expect(impactTiers({ x: [t("Go", 1)], y: [t("SQL", 0.4)] })).toEqual({ x: 3, y: 2 });
  });

  it("is Low for everything when nothing is weighed yet", () => {
    expect(impactTiers({ x: [], y: [] })).toEqual({ x: 1, y: 1 });
  });
});

describe("strongestFirst", () => {
  it("orders by weight and keeps the given order for ties", () => {
    expect(strongestFirst(["d", "b", "c", "a"], (k) => k, TARGETS)).toEqual(["a", "c", "b", "d"]);
    expect(strongestFirst(["y", "x"], (k) => k, {})).toEqual(["y", "x"]);
  });
});

describe("coveredItems", () => {
  const order = ["a", "b", "c"];

  it("gives an item to the first kept point; later and switched-off points show it covered", () => {
    expect(coveredItems(order, TARGETS, () => true)).toEqual({ a: {}, b: {}, c: { spark: "a" } });
  });

  it("a point that is off covers nothing", () => {
    expect(coveredItems(order, TARGETS, (k) => k !== "a")).toEqual({ a: { spark: "c" }, b: {}, c: {} });
  });
});

describe("shortLabel", () => {
  it("keeps a short point whole and trims a long one", () => {
    expect(shortLabel("Built Spark pipelines.")).toBe("Built Spark pipelines.");
    expect(shortLabel("Built batch pipelines in Spark for the finance data team")).toBe("Built batch pipelines in Spark for…");
  });
});

describe("formatScore and signedScore", () => {
  it("shows the score to one decimal, and 100 as 100", () => {
    expect(formatScore(72.44)).toBe("72.4");
    expect(formatScore(72)).toBe("72.0");
    expect(formatScore(100)).toBe("100");
  });

  it("signs a change, so a step of a tenth is seen", () => {
    expect(signedScore(0.1)).toBe("+0.1");
    expect(signedScore(-1.26)).toBe("−1.3");
    expect(signedScore(0.04)).toBe("±0");
  });
});

const fix = (id: string, over: Partial<AtsFix> = {}): AtsFix => ({
  id, type: "bullet", gap: id, importance: "high", grounded: false, text: `Did ${id}.`,
  experience_index: 0, score_delta: 1, default_accept: false, ...over,
});

describe("auto-select and AI-written points", () => {
  const fixes = [fix("a"), fix("b"), fix("h", { type: "headline", grounded: true })];

  it("switches on the confirmed ones and a headline rename, never an unconfirmed one", () => {
    expect(autoSelectDecisions([], new Set(), {}, fixes, { a: true })).toEqual({ "fix:a": "accept", "fix:h": "accept" });
  });

  it("counts the ones still waiting for a yes, the rename aside", () => {
    expect(unconfirmedAi(fixes, { a: true }).map((f) => f.id)).toEqual(["b"]);
  });
});

describe("ScoreRail", () => {
  const props = (over: Partial<ScoreRailProps> = {}): ScoreRailProps => ({
    before: 41.6, after: 58.3, updating: false, stale: false, onRetryScore: vi.fn(),
    pointsOn: 3, pointsTotal: 5, skillsAdded: 1, onAutoSelect: vi.fn(), onClear: vi.fn(),
    onApply: vi.fn(), canApply: true, onTryAnother: vi.fn(), again: { label: "Try another version", cost: "10 credits" }, reusedRun: false, ...over,
  });

  it("shows the JD match score and its lift to one decimal", () => {
    render(<ScoreRail {...props()} />);
    expect(screen.getByRole("img", { name: /JD match 58\.3 with your choices, 41\.6 before tailoring/ })).toBeTruthy();
    expect(screen.getByText("+16.7 from tailoring")).toBeTruthy();
    expect(screen.queryByText(/ATS match/)).toBeNull();
  });

  it("says how many AI-written points need confirming, and takes the user there", () => {
    const onShowUnconfirmed = vi.fn();
    render(<ScoreRail {...props({ unconfirmedAi: 2, onShowUnconfirmed })} />);
    fireEvent.click(screen.getByText("2 AI-written points need your confirmation"));
    expect(onShowUnconfirmed).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^auto-select$/i }).getAttribute("title")).toMatch(
      /the skills your résumé backs.*AI-written points need your confirmation/,
    );
  });

  it("says nothing about confirmation when none are waiting", () => {
    render(<ScoreRail {...props({ unconfirmedAi: 0 })} />);
    expect(screen.queryByTestId("rail-ai-confirm-needed")).toBeNull();
  });
});

describe("bestAiPicks", () => {
  const f = (id: string, importance = "high", type = "bullet") => ({ id, type, importance });
  const targets: Record<string, PointTarget[]> = {
    "fix:a": [t("Kubernetes", 1.5, "high")],
    "fix:b": [t("Terraform", 1.0, "medium")],
    "fix:c": [t("Excel", 0.25, "low")],
    "fix:h": [t("Job title", 2, "medium")],
  };
  const impact = impactTiers(targets);

  it("ticks the strong ones, strongest first, and says why the rest are not", () => {
    const out = bestAiPicks([f("c"), f("b"), f("a")], targets, impact, () => 0, { 0: 5 });
    expect(out.picked).toEqual(["a", "b"]);
    expect(out.skipped).toEqual({ c: "low_impact" });
  });

  it("stops at the room each role has left, keeping the strongest", () => {
    const out = bestAiPicks([f("b"), f("a")], targets, impact, () => 0, { 0: 1 });
    expect(out.picked).toEqual(["a"]);
    expect(out.skipped).toEqual({ b: "role_full" });
  });

  it("needs no room for a headline", () => {
    expect(bestAiPicks([f("h", "medium", "headline")], targets, impact, () => 0, { 0: 0 }).picked).toEqual(["h"]);
  });

  it("goes by the gap's importance before the re-score has named the items", () => {
    const out = bestAiPicks([f("x", "low"), f("y", "medium")], {}, {}, () => 0, { 0: 5 });
    expect(out.picked).toEqual(["y"]);
    expect(out.skipped).toEqual({ x: "low_impact" });
  });
});
