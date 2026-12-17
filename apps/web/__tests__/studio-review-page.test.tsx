// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, act, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/api-client", () => ({
  apiClient: {
    rewriteBullet: vi.fn(),
    updateResume: vi.fn(async () => ({})),
    getResume: vi.fn(),
    projectScore: vi.fn(async () => ({ projected_score: 0 })),
    getJds: vi.fn(async () => []),
    getJd: vi.fn(),
    getSubscription: vi.fn(async () => ({ plan: "free", credits_remaining: 50, costs: {} })),
    createJd: vi.fn(async () => ({ id: "jd-new" })),
    deleteJd: vi.fn(async () => undefined),
  },
}));

import StudioReviewPage from "../app/(builder)/studio/[resumeId]/review/page";
import { apiClient } from "@/lib/api-client";
import { useResumeStore } from "../stores/resume-store";
import { useTailoringStore } from "../stores/tailoring-store";

const ORIGINAL = {
  contact: { name: "Jane" },
  summary: "Did things.",
  experience: [{ title: "Engineer", company: "Acme", bullets: ["Managed the deploy process."] }],
  education: [],
  skills: ["Python"],
};
const TAILORED = {
  ...ORIGINAL,
  summary: "Shipped things.",
  experience: [{ title: "Engineer", company: "Acme", bullets: ["Owned end-to-end CI/CD pipelines."] }],
};

async function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <QueryClientProvider client={qc}>
        <StudioReviewPage params={Promise.resolve({ resumeId: "r1" })} />
      </QueryClientProvider>,
    );
  });
  return result;
}

describe("Studio review page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/");
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
    useResumeStore.setState({ resumeId: "r1", content: ORIGINAL } as never);
    useTailoringStore.setState({
      jdId: "jd1",
      jdText: "Senior engineer",
      pendingContent: null,
      isLoading: false,
      error: null,
      runTailoring: vi.fn(async () => {}),
    } as never);
  });

  it("runs tailoring on arrival so the JD path needs only one click", async () => {
    useTailoringStore.getState().askToTailor();
    await renderPage();
    await waitFor(() =>
      expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1", { start: true }),
    );
    // Once: the browser's Back and Forward bring the page up again.
    expect(useTailoringStore.getState().tailorAsked).toBe(false);
  });

  it("only picks up the run there is when Tailor wasn't pressed", async () => {
    await renderPage();
    await waitFor(() =>
      expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1", { start: false }),
    );
  });

  it("asks for the press, with its cost, when there is no run to pick up", async () => {
    useTailoringStore.setState({ noRun: true } as never);
    await renderPage();
    expect(await screen.findByRole("button", { name: "Tailor Resume · 11 credits" })).toBeEnabled();
  });

  it("finds the job again from the address after a refresh", async () => {
    window.history.replaceState(null, "", "?job=jd7");
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd7", raw_text: "Analyst", company_name: "Acme" } as never);
    await renderPage();
    await waitFor(() =>
      expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1", { start: false }),
    );
    expect(useTailoringStore.getState()).toMatchObject({ jdId: "jd7", jdText: "Analyst", companyName: "Acme" });
  });

  it("does not re-run tailoring when a review is already in progress", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED } as never);
    await renderPage();
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
  });

  // Supersedes an earlier redirect-to-Builder guess. This route owns the
  // whole of tailoring, so with no JD yet it is the place you paste one --
  // which is also what restores Path B, whose only entry point (SourcePanel)
  // was orphaned by the same deletion that took the review.
  it("offers the paste form when no JD has been chosen yet", async () => {
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    await renderPage();
    expect(screen.getByText(/tailor to a job description/i)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not spend a credit before a JD exists", async () => {
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    await renderPage();
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
  });

  it("typing a JD into the paste form starts nothing until Tailor is clicked", async () => {
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    await renderPage();
    const box = screen.getByLabelText(/job description/i);
    fireEvent.change(box, { target: { value: "S" } });
    fireEvent.change(box, { target: { value: "Senior engineer, Python" } });
    // Still the paste form, and no run.
    expect(screen.getByText(/tailor to a job description/i)).toBeTruthy();
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /tailor resume/i }));
    // Named first, as the JD Analyzer asks; nothing runs until it is saved.
    const name = await screen.findByRole("textbox", { name: /analysis name/i });
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: "Acme backend" } });
    fireEvent.click(screen.getByRole("button", { name: /save & tailor/i }));
    await waitFor(() => expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1"));
    expect(apiClient.createJd).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Acme backend", raw_text: "Senior engineer, Python" }),
    );
    expect(useTailoringStore.getState().jdId).toBe("jd-new");
    expect(useTailoringStore.getState().jdText).toBe("Senior engineer, Python");
  });

  it("starts nothing when naming the pasted JD is cancelled", async () => {
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    await renderPage();
    fireEvent.change(screen.getByLabelText(/job description/i), { target: { value: "Senior engineer, Python" } });
    fireEvent.click(screen.getByRole("button", { name: /tailor resume/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }));
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
    expect(apiClient.createJd).not.toHaveBeenCalled();
  });

  it("lists the rewritten bullets to accept or reject", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED } as never);
    await renderPage();
    await waitFor(() => expect(screen.getByText(/CI\/CD pipelines/i)).toBeTruthy());
  });

  it("offers the skills to add", async () => {
    useTailoringStore.setState({
      pendingContent: TAILORED,
      suggestedSkills: ["Kubernetes"],
    } as never);
    await renderPage();
    await waitFor(() => expect(screen.getByText(/Kubernetes/i)).toBeTruthy());
  });

  it("goes straight to the studio when the review is applied", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED } as never);
    await renderPage();
    const apply = await waitFor(() => screen.getAllByRole("button", { name: /apply & preview/i })[0]);
    fireEvent.click(apply);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1/preview"));
  });

  // The JD Analyzer never loads the résumé into the store, so this page is
  // usually the first to need it. Without it there is nothing to diff the
  // tailored bullets against and the review comes up empty.
  it("loads the résumé itself when arriving from the analyzer with a cold store", async () => {
    useResumeStore.getState().resetStore();
    vi.mocked(apiClient.getResume).mockResolvedValue({
      id: "r1", content: ORIGINAL, template_id: "ats_clean",
    } as never);
    useTailoringStore.setState({ pendingContent: TAILORED } as never);
    await renderPage();
    await waitFor(() => expect(screen.getByText(/CI\/CD pipelines/i)).toBeTruthy());
    expect(useResumeStore.getState().content).toEqual(ORIGINAL);
  });

  it("waits for the résumé before tailoring, so every rewrite is seeded as a decision", async () => {
    useResumeStore.getState().resetStore();
    let resolve!: (r: unknown) => void;
    vi.mocked(apiClient.getResume).mockReturnValue(new Promise((r) => { resolve = r; }) as never);
    await renderPage();
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
    await act(async () => resolve({ id: "r1", content: ORIGINAL, template_id: "ats_clean" }));
    await waitFor(() =>
      expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1", { start: false }),
    );
  });

  it("writes the accepted rewrites into the résumé before opening the studio", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED, bulletDecisions: {} } as never);
    await renderPage();
    const apply = await waitFor(() => screen.getAllByRole("button", { name: /apply & preview/i })[0]);
    fireEvent.click(apply);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1/preview"));
    expect(useResumeStore.getState().content?.experience[0].bullets).toEqual([
      "Owned end-to-end CI/CD pipelines.",
    ]);
  });

  it("keeps the original text of a rejected rewrite", async () => {
    useTailoringStore.setState({
      pendingContent: TAILORED,
      bulletDecisions: { exp0_b0: "reject" },
    } as never);
    await renderPage();
    const apply = await waitFor(() => screen.getAllByRole("button", { name: /apply & preview/i })[0]);
    fireEvent.click(apply);
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(useResumeStore.getState().content?.experience[0].bullets).toEqual([
      "Managed the deploy process.",
    ]);
  });

  // An empty rewrite list said "already well-aligned" next to a 40% score.
  it("does not call the résumé a good fit just because nothing was rewritten", async () => {
    useTailoringStore.setState({ pendingContent: ORIGINAL, atsScore: 42 } as never);
    await renderPage();
    await waitFor(() => expect(screen.getByText(/no bullets were rewritten/i)).toBeTruthy());
    expect(screen.queryByText(/well-aligned/i)).toBeNull();
  });

  it("tries another version only after a confirming second click, since it spends a credit", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED, reusedRun: true } as never);
    await renderPage();
    // Two copies: the laptop rail's, and the phone one below the points
    // (the phone dock has room only for Apply). CSS picks one; jsdom has both.
    expect(screen.getAllByText(/this is that result, no credit used/i)).toHaveLength(2);
    const buttons = screen.getAllByRole("button", { name: /try another version/i });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      vi.mocked(useTailoringStore.getState().runTailoring).mockClear();
      fireEvent.click(button);
      expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /uses 10 credits - press again to confirm/i }));
      expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1", { fresh: true });
    }
  });

  it("offers a retry when tailoring fails", async () => {
    useTailoringStore.setState({ error: "Tailoring failed - please try again." } as never);
    await renderPage();
    vi.mocked(useTailoringStore.getState().runTailoring).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(useTailoringStore.getState().runTailoring).toHaveBeenCalledWith("r1", { start: false });
  });

  it("keeps the live score in view with a before and after", async () => {
    useTailoringStore.setState({
      pendingContent: TAILORED, atsScoreBefore: 42, projectedAtsScore: 71,
    } as never);
    await renderPage();
    expect(screen.getByRole("img", { name: /JD match 71\.0 with your choices, 42\.0 before tailoring/i })).toBeTruthy();
    expect(screen.getByText(/\+29\.0 from tailoring/)).toBeTruthy();
  });

  // The user, 2026-12-14: the panel moved with the points, and a wheel over
  // it scrolled them.
  it("keeps the score panel out of what the points scroll in", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED, atsScoreBefore: 42, projectedAtsScore: 71 } as never);
    await renderPage();
    const scroller = screen.getByTestId("review-scroll");
    expect(scroller.contains(screen.getByRole("region", { name: /tailored points/i }))).toBe(true);
    expect(scroller.contains(screen.getByTestId("rail-actions"))).toBe(false);
    for (let el = screen.getByTestId("rail-score").parentElement; el; el = el.parentElement) {
      expect(el.className).not.toMatch(/overflow-y-(auto|scroll)/);
    }
  });

  it("shows an error on the point when its rewrite fails, instead of doing nothing", async () => {
    vi.mocked(apiClient.rewriteBullet).mockRejectedValueOnce(new Error("Out of credits"));
    useTailoringStore.setState({ pendingContent: TAILORED, bulletDecisions: { exp0_b0: "accept" } } as never);
    await renderPage();
    const points = screen.getByRole("region", { name: /tailored points/i });
    fireEvent.click(within(points).getByRole("button", { name: /^rewrite$/i }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/couldn't rewrite this point - out of credits/i));
  });

  // Back from the JD's saved copy, which the store still holds.
  it("opens the review against the résumé it was made from, choices kept, at no cost", async () => {
    let arrive!: (r: unknown) => void;
    vi.mocked(apiClient.getResume).mockReturnValueOnce(new Promise((r) => { arrive = r; }) as never);
    useResumeStore.setState({ resumeId: "saved-1", content: TAILORED } as never);
    useTailoringStore.setState({
      pendingContent: TAILORED, runResumeId: "r1", jobDone: true, bulletDecisions: { exp0_b0: "reject" },
    } as never);
    await renderPage();
    expect(screen.getByText("Opening your review")).toBeTruthy();
    await act(async () => arrive({ id: "r1", content: ORIGINAL, template_id: "modern", updated_at: "2026-12-14T00:00:00Z" }));
    const points = await screen.findByRole("region", { name: /tailored points/i });
    expect(points.textContent).toContain("Managed the deploy process.");
    expect(useTailoringStore.getState().bulletDecisions.exp0_b0).toBe("reject");
    expect(useTailoringStore.getState().runTailoring).not.toHaveBeenCalled();
    // Saved or exported: on to the empty analyzer, not this job's analysis.
    fireEvent.click(screen.getByRole("button", { name: /back to analyzer/i }));
    expect(push).toHaveBeenCalledWith("/jd");
  });

  it("goes back to the analyzer, not to the resume list", async () => {
    useTailoringStore.setState({ pendingContent: TAILORED } as never);
    await renderPage();
    const back = await waitFor(() => screen.getByRole("button", { name: /back to analyzer/i }));
    fireEvent.click(back);
    expect(push).toHaveBeenCalledWith("/jd/jd1");
  });
});

describe("Studio review page — Auto-select", () => {
  const AI = {
    id: "bullet:k8s", type: "bullet", gap: "Kubernetes", importance: "high", grounded: false,
    text: "Ran Kubernetes clusters.", experience_index: 0, score_delta: 5, default_accept: false,
  };
  const LOW = { ...AI, id: "bullet:excel", gap: "Excel", importance: "low", text: "Built Excel reports." };

  beforeEach(() => {
    vi.clearAllMocks();
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
    useResumeStore.setState({ resumeId: "r1", content: ORIGINAL } as never);
    useTailoringStore.setState({
      jdId: "jd1", jdText: "Senior engineer", pendingContent: TAILORED, isLoading: false, error: null,
      runTailoring: vi.fn(async () => {}), atsFixes: [AI, LOW],
      bulletDecisions: { exp0_b0: "reject" },
    } as never);
  });

  const clickAutoSelect = () => fireEvent.click(screen.getAllByRole("button", { name: /auto-select/i })[0]);

  it("asks before adding AI-written points, ticking only the strong ones", async () => {
    await renderPage();
    clickAutoSelect();
    const dialog = await screen.findByRole("dialog", { name: /select the best points/i });
    const boxes = within(dialog).getAllByRole("checkbox");
    // Two points, then the confirmation.
    expect((boxes[0] as HTMLInputElement).checked).toBe(true);
    expect((boxes[1] as HTMLInputElement).checked).toBe(false);
    expect(within(dialog).getByTestId("skip-bullet:excel").textContent).toMatch(/low impact/i);
    const best = within(dialog).getByRole("button", { name: /select best/i }) as HTMLButtonElement;
    expect(best.disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /i have checked the ticked points/i }));
    fireEvent.click(best);
    const s = useTailoringStore.getState();
    expect(s.bulletDecisions["fix:bullet:k8s"]).toBe("accept");
    expect(s.bulletDecisions["fix:bullet:excel"]).toBeUndefined();
    expect(s.bulletDecisions["exp0_b0"]).toBe("accept");
    expect(s.vouchedFixes).toEqual({ "bullet:k8s": true });
    expect(screen.queryByRole("dialog", { name: /select the best points/i })).toBeNull();
  });

  it("selects only the user's own points when asked to", async () => {
    await renderPage();
    clickAutoSelect();
    const dialog = await screen.findByRole("dialog", { name: /select the best points/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /only mine/i }));
    const s = useTailoringStore.getState();
    expect(s.bulletDecisions["exp0_b0"]).toBe("accept");
    expect(s.bulletDecisions["fix:bullet:k8s"]).toBeUndefined();
  });

  // The user, 2026-12-09: one Auto-select takes the best points AND the
  // best skills; only skills the résumé backs (option A), read again against
  // the résumé as the chosen points make it.
  const skill = (id: string, text: string, delta: number, vouched: boolean) => ({
    id: `skill:${id}`, type: "skill", gap: text, importance: "high", grounded: true,
    text, experience_index: null, score_delta: delta, default_accept: vouched,
  });
  const SKILLS = [
    skill("docker", "Docker", 2, true), // vouched by the run
    skill("kubernetes", "Kubernetes", 3, false), // shown only by the AI point
    skill("cicd", "CI/CD", 1, false), // shown by the user's own rewritten point
    skill("terraform", "Terraform", 4, false), // nothing backs it
  ];

  it("asks about skills the résumé doesn't show, the strongest ticked, under the one confirmation", async () => {
    useTailoringStore.setState({ atsFixes: [AI, LOW, ...SKILLS] } as never);
    await renderPage();
    clickAutoSelect();
    const dialog = await screen.findByRole("dialog", { name: /select the best points and skills/i });
    const listed = within(within(dialog).getByRole("region", { name: /skills not shown/i })).getAllByRole("checkbox");
    // Terraform and Kubernetes: nothing the user wrote shows them. Docker is
    // vouched and CI/CD is in the user's own rewritten point: not asked.
    expect(listed.map((b) => b.closest("label")!.textContent)).toEqual([
      expect.stringContaining("Terraform"), expect.stringContaining("Kubernetes"),
    ]);
    expect(listed.every((b) => (b as HTMLInputElement).checked)).toBe(true);
    const best = within(dialog).getByRole("button", { name: /select best/i }) as HTMLButtonElement;
    expect(best.disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /i have checked the ticked points and skills/i }));
    fireEvent.click(best);
    const d = useTailoringStore.getState().bulletDecisions;
    for (const k of ["fix:bullet:k8s", "fix:skill:docker", "fix:skill:kubernetes", "fix:skill:cicd", "fix:skill:terraform", "skill_keep:Python"]) {
      expect(d[k], k).toBe("accept");
    }
  });

  it("leaves off a skill unticked in the dialog, even one a chosen point shows", async () => {
    useTailoringStore.setState({ atsFixes: [AI, LOW, ...SKILLS] } as never);
    await renderPage();
    clickAutoSelect();
    const dialog = await screen.findByRole("dialog", { name: /select the best points and skills/i });
    const skillsBox = within(within(dialog).getByRole("region", { name: /skills not shown/i }));
    fireEvent.click(skillsBox.getByRole("checkbox", { name: /terraform/i }));
    fireEvent.click(skillsBox.getByRole("checkbox", { name: /kubernetes/i }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /i have checked the ticked/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /select mine \+ 1 suggested/i }));
    const d = useTailoringStore.getState().bulletDecisions;
    expect(d["fix:bullet:k8s"]).toBe("accept"); // the point mentions Kubernetes...
    expect(d["fix:skill:kubernetes"]).toBe("reject"); // ...but the skill was unticked
    expect(d["fix:skill:terraform"]).toBe("reject");
    expect(d["fix:skill:docker"]).toBe("accept");
  });

  it("'Only mine' adds no AI point and no skill the résumé doesn't back", async () => {
    useTailoringStore.setState({ atsFixes: [AI, LOW, ...SKILLS] } as never);
    await renderPage();
    clickAutoSelect();
    const dialog = await screen.findByRole("dialog", { name: /select the best points and skills/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /only mine/i }));
    const d = useTailoringStore.getState().bulletDecisions;
    expect(d["fix:skill:kubernetes"]).toBe("reject");
    expect(d["fix:skill:terraform"]).toBe("reject");
    expect(d["fix:skill:docker"]).toBe("accept");
    expect(d["fix:skill:cicd"]).toBe("accept");
  });

  it("asks about skills alone when no AI point is waiting", async () => {
    useTailoringStore.setState({ atsFixes: SKILLS } as never);
    await renderPage();
    clickAutoSelect();
    const dialog = await screen.findByRole("dialog", { name: /select the best points and skills/i });
    expect(within(dialog).queryByRole("list", { name: /points written by ai/i })).toBeNull();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /i have checked the ticked skills: i have these skills/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /select best/i }));
    expect(useTailoringStore.getState().bulletDecisions["fix:skill:terraform"]).toBe("accept");
  });

  it("does not ask about a skill the user already ticked", async () => {
    useTailoringStore.setState({
      atsFixes: [skill("docker", "Docker", 2, true), skill("terraform", "Terraform", 4, false)],
      bulletDecisions: { exp0_b0: "reject", "fix:skill:terraform": "accept" },
    } as never);
    await renderPage();
    clickAutoSelect();
    expect(screen.queryByRole("dialog", { name: /select the best/i })).toBeNull();
    expect(useTailoringStore.getState().bulletDecisions["fix:skill:terraform"]).toBe("accept");
  });

  it("selects straight away when no AI-written point is waiting", async () => {
    useTailoringStore.setState({ atsFixes: [] } as never);
    await renderPage();
    clickAutoSelect();
    expect(screen.queryByRole("dialog", { name: /select the best points/i })).toBeNull();
    expect(useTailoringStore.getState().bulletDecisions["exp0_b0"]).toBe("accept");
  });
});
