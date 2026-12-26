// @vitest-environment jsdom
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Improvement } from "@career-copilot/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/reveal", async (original) => ({ ...(await original<object>()), usePageReady: (r: boolean) => r }));
vi.mock("@/lib/career-profile-client", () => ({ fileUnplacedPoints: vi.fn(async () => null), getCareerProfile: vi.fn(async () => null) }));
const api = vi.hoisted(() => ({
  getResumes: vi.fn(), getSubscription: vi.fn(), parseResumeFile: vi.fn(), startImprovement: vi.fn(),
  getImprovement: vi.fn(), scoreImprovement: vi.fn(), saveImprovement: vi.fn(), rewriteBullet: vi.fn(),
}));
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiClient: api }));

import ImprovePage from "@/app/(app)/improve/page";
import ImprovementPage from "@/app/(app)/improve/[runId]/page";

const point = (id: string, before: string, after: string | null, x = {}) =>
  ({ id, place: "Analyst, Example Retail", before, after, notes: [], reasons: [], question: null, ...x });
const RUN: Improvement = {
  id: "run-1", status: "completed", title: "Asha Rao", score_before: 57, scored_file: true, score_floor: 57, saved_resume_id: null,
  summary: { before: "Hard worker.", after: "Data analyst with five years of reporting." },
  points: [
    point("exp0_b0", "Responsible for reports", "Prepared the reports", { question: "How many reports a month?" }),
    point("exp0_b1", "Helped with the migration", "Led the migration", { reasons: ['says "Led" where your original says you helped'] }),
    point("exp0_b2", "Cut the delay report to 40 minutes", null),
  ],
};
const RESUME = { id: "r-1", title: "Asha Rao", content: {}, template_id: "ats_clean", updated_at: "2026-12-10T09:00:00Z" };
const pdf = () => new File(["%PDF-1.4"], "asha.pdf", { type: "application/pdf" });

async function open(page: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    render(<QueryClientProvider client={client}><Suspense>{page}</Suspense></QueryClientProvider>);
  });
}
const params = Promise.resolve({ runId: "run-1" });
const openRun = () => open(<ImprovementPage params={params} />);
const lastScored = () => api.scoreImprovement.mock.calls.at(-1)?.[1];

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.getResumes.mockResolvedValue([RESUME]);
  api.getSubscription.mockResolvedValue({ plan: "free", status: "active", costs: { improve_resume: 10 } });
  api.parseResumeFile.mockResolvedValue({ ...RESUME, id: "r-new" });
  api.startImprovement.mockResolvedValue({ id: "run-1", status: "pending" });
  api.getImprovement.mockResolvedValue(RUN);
  api.scoreImprovement.mockResolvedValue({ score: 74, numbers_needed: 2 });
  api.saveImprovement.mockResolvedValue({ ...RESUME, id: "r-improved" });
});

describe("Improve Resume: picking one", () => {
  it("says what it costs, and starts on a saved resume", async () => {
    await open(<ImprovePage />);
    expect(await screen.findByText(/10 credits a resume/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Asha Rao/ }));
    expect(api.startImprovement).toHaveBeenCalledWith("r-1", false);
    expect(push).toHaveBeenCalledWith("/improve/run-1");
  });

  it("shows what it does before anything is spent, with the price by the upload", async () => {
    await open(<ImprovePage />);
    expect(await screen.findByRole("heading", { name: "Make every line stronger" })).toBeInTheDocument();
    // The example is the review's own switch, and turns both ways.
    const wording = within(screen.getByRole("group", { name: "Example wording" }));
    await userEvent.click(wording.getByRole("button", { name: "Improved" }));
    expect(wording.getByRole("button", { name: "Improved" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Trained").closest("[data-on]")).toHaveAttribute("data-on", "true");
    await userEvent.click(wording.getByRole("button", { name: "Original" }));
    expect(screen.getByText("Trained").closest("[data-on]")).toHaveAttribute("data-on", "false");
    expect(api.startImprovement).not.toHaveBeenCalled();
    const upload = within(screen.getByRole("region", { name: "Improve a resume" }));
    expect(upload.getByText(/Improving: 10 credits/)).toBeInTheDocument();
    expect(upload.getByRole("button", { name: "Choose a PDF" })).toBeInTheDocument();
  });

  it("takes a dropped PDF and refuses any other file", async () => {
    await open(<ImprovePage />);
    const box = await screen.findByRole("region", { name: "Improve a resume" });
    fireEvent.drop(box, { dataTransfer: { files: [new File(["x"], "cv.docx")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Only PDF files are supported");
    expect(api.parseResumeFile).not.toHaveBeenCalled();
    fireEvent.drop(box, { dataTransfer: { files: [pdf()] } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/improve/run-1"));
  });

  it("reads an upload once, even when starting has to be tried again", async () => {
    api.startImprovement.mockRejectedValueOnce(new Error("Out of credits."));
    await open(<ImprovePage />);
    const file = pdf();
    await userEvent.upload(await screen.findByLabelText("Resume PDF"), file);
    expect(await screen.findByRole("alert")).toHaveTextContent("Out of credits. The file is saved in the list below.");
    await userEvent.upload(screen.getByLabelText("Resume PDF"), file);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/improve/run-1"));
    expect(api.parseResumeFile).toHaveBeenCalledTimes(1);
    expect(api.startImprovement).toHaveBeenLastCalledWith("r-new", true);
  });
});

describe("Improve Resume: the review", () => {
  it("starts with the checked wording on and the doubtful one off, and scores that", async () => {
    await openRun();
    expect(await screen.findByLabelText("ATS score 57 out of 100")).toBeInTheDocument();
    expect(await screen.findByLabelText("ATS score 74 out of 100")).toBeInTheDocument();
    expect(lastScored()).toEqual({ points: { exp0_b0: "Prepared the reports" }, use_summary: true });
    expect(screen.getByText(/says "Led" where your original says you helped/)).toBeInTheDocument();
    expect(screen.getByText("1 of 2 points reworded. A real figure in 2 more points raises the score.")).toBeInTheDocument();
    expect(screen.queryByText("Cut the delay report to 40 minutes")).toBeNull();
    expect(screen.getByText("1 left as written")).toBeInTheDocument();
  });

  it("scores and saves what is chosen, and keeps it through a refresh", async () => {
    await openRun();
    const first = await screen.findByRole("group", { name: "Wording for: Responsible for reports" });
    await userEvent.click(within(first).getByRole("button", { name: "Original" }));
    await userEvent.click(within(screen.getByRole("group", { name: /Helped with/ })).getByRole("button", { name: "Improved" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Which summary to use" })).getByRole("button", { name: "Original" }));
    const choices = { points: { exp0_b1: "Led the migration" }, use_summary: false };
    await waitFor(() => expect(lastScored()).toEqual(choices));
    expect(JSON.parse(sessionStorage.getItem("kripax:improve:run-1")!).summary).toBe(false);
    await userEvent.click(screen.getAllByRole("button", { name: "Save as a new resume" })[0]);
    expect(api.saveImprovement).toHaveBeenCalledWith("run-1", choices);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r-improved"));
  });

  it("undoes a choice that would take the score below the original's", async () => {
    api.scoreImprovement.mockImplementation(async (_: string, c: { points: Record<string, string> }) =>
      ({ score: c.points.exp0_b1 ? 52 : 74, numbers_needed: 0 }));
    await openRun();
    expect(await screen.findByLabelText("ATS score 74 out of 100")).toBeInTheDocument();
    const doubtful = screen.getByRole("group", { name: /Helped with/ });
    await userEvent.click(within(doubtful).getByRole("button", { name: "Improved" }));
    expect(await screen.findByText(/would lower the score below 57, so it was undone/)).toBeInTheDocument();
    expect(within(doubtful).getByRole("button", { name: "Original" })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByLabelText("ATS score 74 out of 100")).toBeInTheDocument();
    expect(screen.queryByLabelText("ATS score 52 out of 100")).toBeNull();
  });

  it("puts in a figure only when the person gives one", async () => {
    api.rewriteBullet.mockResolvedValue({ rewritten_text: "Prepared 12 reports a month", reverted_reasons: [] });
    await openRun();
    await userEvent.type(await screen.findByLabelText("How many reports a month?"), "12");
    await userEvent.click(screen.getByRole("button", { name: "Add to point" }));
    expect(api.rewriteBullet).toHaveBeenCalledWith({
      bullet_text: "Prepared the reports", mode: "add_number", figure: "12", question: "How many reports a month?",
    });
    await waitFor(() => expect(lastScored().points.exp0_b0).toBe("Prepared 12 reports a month"));
    expect(screen.queryByLabelText("How many reports a month?")).toBeNull();
  });

  it("a saved run opens its resume instead of making another", async () => {
    api.getImprovement.mockResolvedValue({ ...RUN, saved_resume_id: "r-improved" });
    await openRun();
    expect(await screen.findByRole("link", { name: "Open in Builder" })).toHaveAttribute("href", "/studio/r-improved");
    expect(screen.queryByRole("button", { name: "Save as a new resume" })).toBeNull();
    for (const b of screen.getAllByRole("button", { name: "Improved" })) expect(b).toBeDisabled();
  });

  it.each([
    ["nothing", "No new wording would raise the score"],
    ["failed", "The resume wasn't improved"],
  ] as const)("%s: says the credits came back", async (status, title) => {
    api.getImprovement.mockResolvedValue({ ...RUN, status, points: [], summary: null });
    await openRun();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(/credits were returned/)).toBeInTheDocument();
  });
});
