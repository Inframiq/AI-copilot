// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted, so the spy has to be created inside the factory and
// pulled back out afterwards.
vi.mock("@/lib/api-client", () => ({
  apiClient: {
    projectScore: vi.fn(async () => ({
      projected_score: 70,
      fix_deltas: { f1: 0, f2: 9 },
      bullet_deltas: { exp0_b0: 18 },
    })),
  },
}));

import { apiClient } from "../lib/api-client";
import { useTailoringStore } from "../stores/tailoring-store";
import { useResumeStore } from "../stores/resume-store";

const projectScore = vi.mocked(apiClient.projectScore);

const CONTENT = {
  contact: { name: "A" }, summary: "S",
  experience: [{ title: "E", company: "X", bullets: ["b"] }],
  education: [], skills: ["Python"],
};

beforeEach(() => {
  vi.clearAllMocks();
  useTailoringStore.getState().resetStore();
  useResumeStore.getState().resetStore();
  useResumeStore.setState({ content: CONTENT } as never);
  useTailoringStore.setState({
    sessionId: "s1",
    pendingContent: CONTENT,
    atsFixes: [
      { id: "f1", type: "skill", text: "Kubernetes", gap: "Kubernetes", importance: "high", score_delta: 27, grounded: true },
      { id: "f2", type: "skill", text: "Terraform", gap: "Terraform", importance: "high", score_delta: 27, grounded: true },
    ],
  } as never);
});

describe("live fix deltas", () => {
  it("stores what each fix is worth right now, not what it was worth at pipeline time", async () => {
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() => expect(projectScore).toHaveBeenCalled(), { timeout: 2000 });
    await vi.waitFor(() =>
      expect(useTailoringStore.getState().fixDeltas).toEqual({ f1: 0, f2: 9 }),
    );
  });

  it("keeps the last live values when a refresh fails", async () => {
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() => expect(useTailoringStore.getState().fixDeltas.f2).toBe(9));
    projectScore.mockRejectedValueOnce(new Error("boom"));
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() => expect(useTailoringStore.getState().projectedScoreStale).toBe(true));
    // Blanking them would make every badge read +0 on a transient failure.
    expect(useTailoringStore.getState().fixDeltas.f2).toBe(9);
  });

  it("holds the numbers shown from the first re-score on", async () => {
    const s = () => useTailoringStore.getState();
    s().refreshProjectedScore();
    await vi.waitFor(() => expect(s().shownFixDeltas).toEqual({ f1: 0, f2: 9 }));
    projectScore.mockResolvedValueOnce({ projected_score: 72, fix_deltas: { f1: 4, f2: 1, f3: 5 }, bullet_deltas: { exp0_b0: 2 } } as never);
    s().setFixDecision("f1", "accept");
    await vi.waitFor(() => expect(s().fixDeltas).toEqual({ f1: 4, f2: 1, f3: 5 }));
    // The live values moved; what is on the cards did not (a new one joins).
    expect(s().shownFixDeltas).toEqual({ f1: 0, f2: 9, f3: 5 });
    expect(s().shownBulletDeltas).toEqual({ exp0_b0: 18 });
    expect(s().projectedAtsScore).toBe(72);
  });

  it("measures a point again once its text changes, and only that point", async () => {
    const s = () => useTailoringStore.getState();
    s().refreshProjectedScore();
    await vi.waitFor(() => expect(s().shownFixDeltas.f2).toBe(9));
    projectScore.mockResolvedValueOnce({ projected_score: 72, fix_deltas: { f1: 4, f2: 1 }, bullet_deltas: { exp0_b0: 2 } } as never);
    s().updateFixText("f2", "Terraform, 40 modules");
    await vi.waitFor(() => expect(s().shownFixDeltas).toEqual({ f1: 0, f2: 1 }));
    expect(s().shownBulletDeltas).toEqual({ exp0_b0: 18 });
    expect(s().deltasToRefresh).toEqual({});
    projectScore.mockResolvedValueOnce({ projected_score: 72, fix_deltas: { f1: 4, f2: 1 }, bullet_deltas: { exp0_b0: 2 } } as never);
    s().updatePendingBullet("exp0_b0", "rewritten");
    await vi.waitFor(() => expect(s().shownBulletDeltas).toEqual({ exp0_b0: 2 }));
    expect(s().shownFixDeltas).toEqual({ f1: 0, f2: 1 });
  });

  it("drops the numbers with the run", async () => {
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() => expect(useTailoringStore.getState().shownFixDeltas.f2).toBe(9));
    useTailoringStore.getState().resetStore();
    expect(useTailoringStore.getState().shownFixDeltas).toEqual({});
    expect(useTailoringStore.getState().shownBulletDeltas).toEqual({});
  });

  it("starts empty, so the pipeline value is what shows until the first tick lands", () => {
    expect(useTailoringStore.getState().fixDeltas).toEqual({});
  });

  it("stores the live value for each rewritten bullet too", async () => {
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() =>
      expect(useTailoringStore.getState().bulletDeltas).toEqual({ exp0_b0: 18 }),
    );
  });

  // The session stores only the tailored side of each rewrite, so without the
  // candidate's own text the server cannot score "this rewrite turned off"
  // and the badge stays frozen at its pipeline value.
  it("sends the candidate's own text for each rewritten bullet", async () => {
    useTailoringStore.setState({
      pendingContent: { ...CONTENT, experience: [{ title: "E", company: "X", bullets: ["rewritten"] }] },
    } as never);
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() => expect(projectScore).toHaveBeenCalled());
    const originals = projectScore.mock.calls[0][4];
    expect(originals).toEqual({ exp0_b0: "b" });
  });

  // "+81 from tailoring" with one +39 badge and nothing else: the re-score
  // now sends the résumé built up step by step and keeps what each added.
  it("sends the score steps and keeps what each step added", async () => {
    useTailoringStore.setState({ atsScoreBefore: 19 } as never);
    projectScore.mockResolvedValueOnce({
      projected_score: 100, fix_deltas: {}, bullet_deltas: {},
      part_scores: { start: 19, headline: 58, summary: 80, reworded: 100, ai_points: 100, skills: 100, misc: 100 },
    } as never);
    useTailoringStore.getState().refreshProjectedScore();
    await vi.waitFor(() => expect(projectScore).toHaveBeenCalled());
    const steps = projectScore.mock.calls[0][5]!;
    expect(steps.map((p) => p.key)).toEqual(["start", "headline", "summary", "reworded", "ai_points", "skills", "misc"]);
    await vi.waitFor(() =>
      expect(useTailoringStore.getState().scoreBreakdown?.filter((r) => r.delta).map((r) => [r.key, r.delta])).toEqual([
        ["headline", 39], ["summary", 22], ["reworded", 20],
      ]),
    );
  });
});

describe("the JD match score rework", () => {
  const TARGETS = { exp0_b0: [{ term: "Spark", key: "spark", importance: "high", weight: 1.5 }] };

  it("takes the score to one decimal, and each point's job items", async () => {
    const s = () => useTailoringStore.getState();
    projectScore.mockResolvedValueOnce({
      projected_score: 72, projected_score_exact: 72.4, fix_deltas: {}, bullet_deltas: {}, point_targets: TARGETS,
    } as never);
    s().refreshProjectedScore();
    await vi.waitFor(() => expect(s().projectedAtsScore).toBe(72.4));
    expect(s().pointTargets).toEqual(TARGETS);
  });

  it("falls back to the whole number from an older deploy", async () => {
    const s = () => useTailoringStore.getState();
    projectScore.mockResolvedValueOnce({ projected_score: 72, fix_deltas: {}, bullet_deltas: {} } as never);
    s().refreshProjectedScore();
    await vi.waitFor(() => expect(s().projectedAtsScore).toBe(72));
  });

  it("keeps a confirmation for the run, and drops it with the run", () => {
    const s = () => useTailoringStore.getState();
    s().setVouched("f1", true);
    expect(s().vouchedFixes).toEqual({ f1: true });
    s().resetStore();
    expect(s().vouchedFixes).toEqual({});
    expect(s().pointTargets).toEqual({});
  });
});
