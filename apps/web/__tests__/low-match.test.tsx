// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";

// A job outside the person's field (a match under 30%): asked about before
// anything is made, then only what they chose, and nothing on the résumé
// until they place it and say it is true.
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiClient: {
    tailorResume: vi.fn(),
    getSession: vi.fn(),
    getSavedAnalysis: vi.fn(),
    analyzeJd: vi.fn(),
    projectScore: vi.fn(async () => ({ projected_score: 20 })),
    getJds: vi.fn(async () => []),
    getSubscription: vi.fn(async () => ({ plan: "free", credits_remaining: 50, costs: {} })),
  },
}));

import StudioReviewPage from "../app/(builder)/studio/[resumeId]/review/page";
import { apiClient } from "@/lib/api-client";
import { queryClient } from "@/lib/query-client";
import { useCreditsStore } from "../stores/credits-store";
import { useResumeStore } from "../stores/resume-store";
import { buildMergedContent, useTailoringStore } from "../stores/tailoring-store";

const BULLETS = ["Ran email campaigns.", "Planned events."];
const RESUME = {
  contact: { name: "Jane" },
  headline: "Marketing Coordinator",
  summary: "Runs campaigns.",
  experience: [
    { title: "Coordinator", company: "Brightline", bullets: BULLETS },
    { title: "Assistant", company: "Acme", bullets: ["1", "2", "3", "4", "5", "6", "7"].map((n) => `Did task ${n}.`) },
  ],
  education: [],
  skills: ["Excel"],
};
const fix = <T extends object>(x: T) => ({
  importance: "high", grounded: false, experience_index: null, score_delta: 5, default_accept: false, ...x,
});
const POINT = fix({ id: "bullet:sql", type: "bullet", gap: "SQL", text: "Queried sales tables with SQL for a class project.", section: "volunteer" });
const FIXES = [
  fix({ id: "skill:tableau", type: "skill", gap: "Tableau", text: "Tableau", grounded: true }),
  fix({ id: "headline:job-title", type: "headline", gap: "job title", text: "Data Analyst | Excel" }),
];
const session = (mode: string, fixes: object[] = FIXES) => ({
  session_id: "s1", resume_id: "r1", jd_id: "jd1", status: "completed", mode, tailored_content: RESUME,
  ats_score: 12, ats_score_before: 12, matched_skills: ["Excel"], missing_skills: ["SQL", "Tableau"],
  company_keywords: [], suggested_skills: [], ats_fixes: fixes,
});
const analysis = (ats_score: number) => ({ ats_score, matched_skills: [], missing_skills: [], company_keywords: [] });
const api = vi.mocked(apiClient);
/** What was asked of POST /ai/tailor: whether it may start a run, and which. */
const asked = () => api.tailorResume.mock.calls.map((c) => ({ start: c[5], mode: c[6] }));

beforeEach(() => {
  vi.clearAllMocks();
  queryClient.clear();
  useCreditsStore.setState({ refusal: null });
  useResumeStore.getState().resetStore();
  useTailoringStore.getState().resetStore();
  useResumeStore.setState({ resumeId: "r1", content: RESUME } as never);
  useTailoringStore.setState({ jdId: "jd1", jdText: "Data analyst" } as never);
  api.tailorResume.mockImplementation((async (...a: unknown[]) =>
    a[5] === false ? undefined : { session_id: "s1", status: "pending" }) as never);
  api.getSavedAnalysis.mockResolvedValue(null);
  api.getSession.mockResolvedValue(session("full", []) as never);
});

const store = () => useTailoringStore.getState();

describe("the match, before tailoring", () => {
  it("stops a job under 30% and makes nothing", async () => {
    api.getSavedAnalysis.mockResolvedValue(analysis(29) as never);
    await store().runTailoring("r1");
    expect(store()).toMatchObject({ lowMatch: { score: 29 }, isLoading: false, pendingContent: null });
    expect(api.tailorResume).not.toHaveBeenCalled();
    expect(api.analyzeJd).not.toHaveBeenCalled(); // analyzed already: free
  });

  it("tailors one at 30% as before", async () => {
    api.getSavedAnalysis.mockResolvedValue(analysis(30) as never);
    await store().runTailoring("r1");
    expect(asked()).toEqual([{ start: true, mode: "full" }]);
    expect(store().lowMatch).toBeNull();
  });

  it("analyzes a job not analyzed yet, once, and keeps the result for its page", async () => {
    api.analyzeJd.mockResolvedValue(analysis(12) as never);
    await store().runTailoring("r1");
    expect(api.analyzeJd).toHaveBeenCalledTimes(1);
    expect(store()).toMatchObject({ lowMatch: { score: 12 }, checkingMatch: false, profileAnalysis: { resumeId: "r1", atsScore: 12 } });
    expect(asked()).toEqual([{ start: false, mode: undefined }]); // only looked
  });

  it("pays for no check the tailoring after it can't be paid for", async () => {
    queryClient.setQueryData(["subscription"], { credits_remaining: 10, costs: { tailor: 10, analyze: 1 } });
    await store().runTailoring("r1");
    expect(api.analyzeJd).not.toHaveBeenCalled();
    expect(store().error).toMatch(/costs 11 credits and you have 10/);
    expect(useCreditsStore.getState().refusal).toMatchObject({ kind: "credits", cost: 11, have: 10 });
  });

  it("says so when the check fails, and tailors nothing", async () => {
    api.analyzeJd.mockRejectedValue(new Error("The analysis didn't finish. No credits were used - try again."));
    await store().runTailoring("r1");
    expect(store()).toMatchObject({ isLoading: false, checkingMatch: false, tailorMode: null });
    expect(store().error).toMatch(/No credits were used/);
    expect(asked().some((a) => a.start)).toBe(false);
  });

  it("joins a run on its way instead of starting another", async () => {
    api.tailorResume.mockResolvedValue({ session_id: "s1", status: "pending" });
    api.getSession.mockResolvedValue(session("basics") as never);
    await store().runTailoring("r1");
    expect(asked().every((a) => a.start === false)).toBe(true);
    expect(api.analyzeJd).not.toHaveBeenCalled();
    expect(store().tailorMode).toBe("basics");
  });

  it("asks again about a job tailored before, from that run's own score", async () => {
    api.tailorResume.mockResolvedValue({ session_id: "s1", status: "completed", reused: true });
    api.getSession.mockResolvedValue(session("basics") as never);
    await store().runTailoring("r1");
    expect(store().lowMatch).toEqual({ score: 12 });
    expect(api.analyzeJd).not.toHaveBeenCalled();
  });

  it("makes another version of the same kind of run, with no second check", async () => {
    useTailoringStore.setState({ tailorMode: "new_points" });
    await store().runTailoring("r1", { fresh: true });
    expect(asked()).toEqual([{ start: true, mode: "new_points" }]);
    expect(api.getSavedAnalysis).not.toHaveBeenCalled();
  });
});

async function renderPage() {
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <StudioReviewPage params={Promise.resolve({ resumeId: "r1" })} />
      </QueryClientProvider>,
    );
  });
}

describe("the popup and what follows it", () => {
  beforeEach(() => {
    api.getSavedAnalysis.mockResolvedValue(analysis(12) as never);
    store().askToTailor();
  });

  it("offers another job, skills and headline, or new points, each with its price", async () => {
    await renderPage();
    const popup = await screen.findByRole("dialog", { name: /outside your area of work/i });
    expect(popup).toHaveTextContent("matches only 12%");
    expect(popup).toHaveTextContent("3 credits");
    expect(popup).toHaveTextContent("10 credits");
    fireEvent.click(within(popup).getByRole("button", { name: "Choose another job" }));
    expect(push).toHaveBeenCalledWith("/jd/jd1");
    expect(api.tailorResume).not.toHaveBeenCalled();
  });

  it("updates skills and headline only, all off, with new points one press away", async () => {
    api.getSession.mockResolvedValue(session("basics") as never);
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Update skills and headline" }));
    expect(await screen.findByText("Data Analyst | Excel")).toBeInTheDocument();
    expect(asked()).toEqual([{ start: true, mode: "basics" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    // Nothing about the points and summary it leaves alone, nor picked for them.
    for (const gone of [/Ran email campaigns/, /^Auto-select$/, /Not changed/, /Humanize/]) expect(screen.queryByText(gone)).toBeNull();
    const merged = buildMergedContent(RESUME as never, RESUME as never, store().bulletDecisions, [], store().atsFixes);
    expect(merged).toMatchObject({ headline: "Marketing Coordinator", skills: ["Excel"], summary: "Runs campaigns." });

    const more = screen.getAllByRole("button", { name: "Write new points" })[0];
    fireEvent.click(more);
    expect(asked()).toHaveLength(1); // the first press only arms it
    fireEvent.click(screen.getByRole("button", { name: /Uses 10 credits - press again/ }));
    await waitFor(() => expect(asked()[1]).toEqual({ start: true, mode: "new_points" }));
  });

  it("puts a new point on the résumé only once it has a place and is confirmed", async () => {
    api.getSession.mockResolvedValue(session("new_points", [...FIXES, POINT]) as never);
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Write new points/ }));
    const card = (await screen.findByText(POINT.text)).closest("li")!;
    const on = within(card).getByRole("switch");
    const merged = () => buildMergedContent(RESUME as never, RESUME as never, store().bulletDecisions, [], store().atsFixes);

    fireEvent.click(within(card).getByRole("checkbox"));
    expect(on).toBeDisabled(); // true, but nowhere to go
    expect(store().bulletDecisions["fix:bullet:sql"]).toBe("reject");

    const place = within(card).getByRole("combobox", { name: /Where should this go/ });
    expect(within(place).getByRole("option", { name: "Volunteer (suggested)" })).toBeEnabled();
    expect(within(place).getByRole("option", { name: "Bullet in Assistant · Acme (full)" })).toBeDisabled();
    fireEvent.change(place, { target: { value: "volunteer" } });
    expect(merged().volunteer).toEqual([POINT.text]);
    fireEvent.change(place, { target: { value: "exp:0" } });
    expect(merged().volunteer).toBeUndefined();
    expect(merged().experience[0].bullets).toEqual([...BULLETS, POINT.text]);

    fireEvent.click(within(card).getByRole("checkbox")); // not true after all
    expect(merged().experience[0].bullets).toEqual(BULLETS);
  });
});
