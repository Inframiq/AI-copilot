// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/api-client", () => ({
  ApiError: class ApiError extends Error { status = 0; },
  apiClient: {
    getLearningItems: vi.fn().mockResolvedValue([]),
    getJds: vi.fn().mockResolvedValue([]),
    getResumes: vi.fn().mockResolvedValue([]),
    getSubscription: vi.fn().mockResolvedValue({ plan: "premium", status: "active", credits_remaining: 34, credits_allotment: 50, costs: {} }),
    createJd: vi.fn(),
    analyzeJd: vi.fn(),
    deleteJd: vi.fn(),
    updateJdTitle: vi.fn(),
    updateJdStatus: vi.fn(),
    getLatestJdSession: vi.fn(),
  },
}));

vi.mock("@/lib/career-profile-client", () => ({
  getCareerProfile: vi.fn().mockResolvedValue(null),
  appendMiscPoints: vi.fn(),
}));

import JDIndexPage from "../app/(app)/jd/page";
import { useTailoringStore } from "../stores/tailoring-store";
import { useResumeStore } from "../stores/resume-store";
import { apiClient } from "../lib/api-client";

function renderWithQueryClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("JDIndexPage — Tailor Resume", () => {
  beforeEach(() => {
    useTailoringStore.getState().resetStore();
    useResumeStore.getState().resetStore();
    vi.clearAllMocks();
  });

  it("shows the company Save before the JD is saved, and says when the company is kept", async () => {
    renderWithQueryClient(<JDIndexPage />);
    const save = await screen.findByRole("button", { name: "Save company" });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Target Company/), "Stripe");
    expect(screen.getByText("Saved with this job when you analyze it.")).toBeTruthy();
  });

  // Regression: clicking "Tailor Resume" right after a completed analysis
  // wiped the just-computed ATS score / matched / missing skills before
  // navigating to Studio, because handleTailor's defensive setJd() re-sync
  // (same jdId/jdText, not a real JD change) also resets those fields —
  // needed so a genuinely *different* JD doesn't carry over the previous
  // one's badge, but this call isn't that case. Studio's TailoringForm
  // reads those fields straight off the store, so nothing auto-populated.
  it("keeps the ATS score and matched/missing skills after clicking Tailor Resume, instead of wiping them", async () => {
    useResumeStore.getState().setResume(
      "resume-1",
      { contact: { name: "Jane Doe", email: "jane@example.com" }, experience: [], education: [], skills: [] },
      "ats_clean"
    );
    useTailoringStore.getState().setJd("jd-1", "We need a senior engineer with Python.");
    useTailoringStore.setState({
      // profileAnalysis is where an analysis lives now; the flat fields are
      // the review's copy of it.
      profileAnalysis: { resumeId: "resume-1", atsScore: 72, matchedSkills: ["Python"], missingSkills: ["AWS"] },
      atsScore: 72,
      matchedSkills: ["Python"],
      missingSkills: ["AWS"],
    });

    renderWithQueryClient(<JDIndexPage />);

    await userEvent.click(await screen.findByRole("button", { name: /^Tailor$/ }));

    const state = useTailoringStore.getState();
    expect(state.atsScore).toBe(72);
    expect(state.matchedSkills).toEqual(["Python"]);
    expect(state.missingSkills).toEqual(["AWS"]);
    expect(state.jdId).toBe("jd-1");
    expect(state.jdText).toBe("We need a senior engineer with Python.");
    expect(mockPush).toHaveBeenCalledWith("/studio/resume-1/review");
  });

  // The user, 2026-12-14: after an export the analyzer still showed that job.
  it("opens empty once the last job's résumé was saved or exported", async () => {
    const analyzed = () => {
      useTailoringStore.getState().setJd("jd-1", "We need a senior engineer with Python.");
      useTailoringStore.setState({ companyName: "Acme", profileAnalysis: { resumeId: "resume-1", atsScore: 72, matchedSkills: ["Python"], missingSkills: ["AWS"] } });
    };
    analyzed();
    const { unmount } = renderWithQueryClient(<JDIndexPage />);
    expect((await screen.findByLabelText<HTMLTextAreaElement>("Job posting")).value).toContain("senior engineer");
    expect(screen.getByText("Good fit")).toBeTruthy();
    unmount();

    useTailoringStore.getState().markJobDone();
    renderWithQueryClient(<JDIndexPage />);
    expect((await screen.findByLabelText<HTMLTextAreaElement>("Job posting")).value).toBe("");
    expect(screen.queryByText("Good fit")).toBeNull();
    expect((screen.getByLabelText(/Target Company/) as HTMLInputElement).value).toBe("");
    expect(useTailoringStore.getState()).toMatchObject({ jdId: null, jobDone: false, profileAnalysis: null });
  });

  // "55% · Needs Work" read as the score or the JD needing work. The verdict
  // is about the résumé against this job, and the fix is the Tailor button.
  it.each([
    [45, "Needs tailoring"],
    [65, "Good fit"],
    [85, "Strong fit"],
  ])("labels a %i%% score as the résumé's match: %s", async (score, verdict) => {
    useTailoringStore.getState().setJd("jd-1", "We need a senior engineer with Python.");
    useTailoringStore.setState({
      profileAnalysis: { resumeId: "resume-1", atsScore: score, matchedSkills: ["Python"], missingSkills: ["AWS"] },
    });

    renderWithQueryClient(<JDIndexPage />);

    expect(await screen.findByText(`${score}%`)).toBeInTheDocument();
    expect(screen.getByText("Résumé match")).toBeInTheDocument();
    expect(screen.getByText(verdict)).toBeInTheDocument();
    expect(screen.queryByText(/needs work/i)).toBeNull();
  });

  // The marks belong to the text that was analyzed, so an edit clears them.
  it("marks the analyzed posting's skills, until the posting is changed", async () => {
    useTailoringStore.getState().setJd("jd-1", "Python daily, some AWS.");
    useTailoringStore.setState({
      profileAnalysis: { resumeId: "resume-1", atsScore: 65, matchedSkills: ["Python"], missingSkills: ["AWS"] },
    });
    const { container } = renderWithQueryClient(<JDIndexPage />);
    const box = await screen.findByLabelText<HTMLTextAreaElement>("Job posting");
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Python", "AWS"]);
    await userEvent.type(box, " Remote.");
    expect(container.querySelector("mark")).toBeNull();
    expect(box.value).toBe("Python daily, some AWS. Remote.");
  });

  // End-to-end human flow, driven entirely through the real UI (not by
  // pre-seeding the store): paste JD1, Analyze, confirm the Save-As modal,
  // Tailor Resume, navigate back to JD Analyzer (component unmount+remount
  // — the store and query cache survive that, same as a real client-side
  // nav), paste a second, unrelated JD, Analyze, Tailor Resume again. None
  // of JD1's analysis should still be present once JD2's own analysis has
  // completed.
  // Analyze asked for a name; Tailor went straight on and the run saved the
  // JD under its first line.
  it("asks for a name when Tailor is clicked on a JD not saved yet, then tailors it", async () => {
    const user = userEvent.setup();
    useResumeStore.getState().setResume(
      "resume-1",
      { contact: { name: "Jane Doe", email: "jane@example.com" }, experience: [], education: [], skills: [] },
      "ats_clean",
    );
    vi.mocked(apiClient.createJd).mockResolvedValueOnce({ id: "jd-9", title: "Acme backend" } as any);
    renderWithQueryClient(<JDIndexPage />);
    await user.click(await screen.findByPlaceholderText(/Paste the full job posting here/));
    await user.paste("Backend Engineer role needing Python and AWS.");
    await user.click(screen.getByRole("button", { name: /^Tailor$/ }));

    expect(await screen.findByText("Save job description as")).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    const name = screen.getByRole("textbox", { name: /analysis name/i });
    await user.clear(name);
    await user.type(name, "Acme backend");
    await user.click(screen.getByRole("button", { name: /save & tailor/i }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/studio/resume-1/review"));
    expect(apiClient.createJd).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Acme backend", raw_text: "Backend Engineer role needing Python and AWS." }),
    );
    expect(useTailoringStore.getState().jdId).toBe("jd-9");
    expect(apiClient.analyzeJd).not.toHaveBeenCalled();
  });

  it("does not tailor when naming is cancelled", async () => {
    const user = userEvent.setup();
    useResumeStore.getState().setResume(
      "resume-1",
      { contact: { name: "Jane Doe", email: "jane@example.com" }, experience: [], education: [], skills: [] },
      "ats_clean",
    );
    renderWithQueryClient(<JDIndexPage />);
    await user.click(await screen.findByPlaceholderText(/Paste the full job posting here/));
    await user.paste("Backend Engineer role needing Python and AWS.");
    await user.click(screen.getByRole("button", { name: /^Tailor$/ }));
    await user.click(await screen.findByRole("button", { name: /^cancel$/i }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(apiClient.createJd).not.toHaveBeenCalled();
  });

  it("does not leak ATS results from one JD into the next", async () => {
    const user = userEvent.setup();
    useResumeStore.getState().setResume(
      "resume-1",
      { contact: { name: "Jane Doe", email: "jane@example.com" }, experience: [], education: [], skills: [] },
      "ats_clean"
    );

    vi.mocked(apiClient.createJd).mockResolvedValueOnce({
      id: "jd-1",
      user_id: "u1",
      title: "Backend Engineer role",
      raw_text: "Backend Engineer role needing Python and AWS.",
      parsed_skills: [],
      status: "not_applied",
      created_at: new Date().toISOString(),
    } as any);
    vi.mocked(apiClient.analyzeJd).mockResolvedValueOnce({
      ats_score: 40,
      matched_skills: ["Python"],
      missing_skills: ["AWS"],
      company_keywords: ["fast-paced"],
    });

    const { unmount } = renderWithQueryClient(<JDIndexPage />);

    // Pasted, as the placeholder asks — not typed. Typing re-renders the
    // whole page once per keystroke, which pushed this test past vitest's
    // 5s limit when the full suite ran in parallel.
    // The page shows placeholders until its data has loaded (lib/reveal).
    await user.click(await screen.findByPlaceholderText(/Paste the full job posting here/));
    await user.paste("Backend Engineer role needing Python and AWS.");
    await user.click(screen.getByRole("button", { name: /^Analyze$/ }));

    // Save-As modal — brand-new JD text, so it must be named before analysis runs.
    await user.click(await screen.findByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(useTailoringStore.getState().atsScore).toBe(40));
    expect(useTailoringStore.getState().jdId).toBe("jd-1");

    // "Not Matched" keywords are information, not a picker: which gaps
    // tailoring closes is decided on the review screen, ranked by ATS gain.
    // Twice now: the chip, and the word marked in the posting.
    for (const el of screen.getAllByText("AWS")) expect(el.closest("[aria-pressed]")).toBeNull();

    await user.click(screen.getByRole("button", { name: /^Tailor$/ }));
    expect(mockPush).toHaveBeenCalledWith("/studio/resume-1/review");

    // Simulate navigating away to Studio and back to JD Analyzer — the
    // store and query cache persist across this, a full component remount
    // does not reset either.
    unmount();

    vi.mocked(apiClient.createJd).mockResolvedValueOnce({
      id: "jd-2",
      user_id: "u1",
      title: "Frontend Engineer role",
      raw_text: "Frontend Engineer role needing React and TypeScript.",
      parsed_skills: [],
      status: "not_applied",
      created_at: new Date().toISOString(),
    } as any);
    vi.mocked(apiClient.analyzeJd).mockResolvedValueOnce({
      ats_score: 85,
      matched_skills: ["React", "TypeScript"],
      missing_skills: ["GraphQL"],
      company_keywords: [],
    });

    renderWithQueryClient(<JDIndexPage />);

    const jdTextarea = await screen.findByPlaceholderText(/Paste the full job posting here/);
    await user.clear(jdTextarea);
    await user.click(jdTextarea);
    await user.paste("Frontend Engineer role needing React and TypeScript.");
    await user.click(screen.getByRole("button", { name: /^Analyze$/ }));
    await user.click(await screen.findByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(useTailoringStore.getState().atsScore).toBe(85));

    const state = useTailoringStore.getState();
    expect(state.jdId).toBe("jd-2");
    expect(state.matchedSkills).toEqual(["React", "TypeScript"]);
    expect(state.missingSkills).toEqual(["GraphQL"]);

    await user.click(screen.getByRole("button", { name: /^Tailor$/ }));

    const finalState = useTailoringStore.getState();
    expect(finalState.atsScore).toBe(85);
    expect(finalState.matchedSkills).toEqual(["React", "TypeScript"]);
    expect(finalState.missingSkills).toEqual(["GraphQL"]);
    expect(finalState.jdId).toBe("jd-2");
  });
});

describe("JDIndexPage — uploading a different resume", () => {
  // No résumé in the store: the page then offers "or upload a resume".
  beforeEach(() => {
    useTailoringStore.getState().resetStore();
    useResumeStore.getState().resetStore();
    vi.clearAllMocks();
  });

  // Test CODE-002: the server only reads PDFs up to 10 MB, so the picker
  // takes nothing else (it used to offer Word files).
  it("takes only a PDF up to 10 MB", async () => {
    const { container } = renderWithQueryClient(<JDIndexPage />);
    await userEvent.click(await screen.findByRole("button", { name: "or upload a resume" }));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toBe(".pdf");
    expect(screen.getByText("PDF · up to 10 MB")).toBeTruthy();

    const pick = (file: File) => userEvent.upload(input, file, { applyAccept: false });
    await pick(new File(["x"], "resume.docx"));
    expect(screen.getByText(/Only PDF files are supported/)).toBeTruthy();

    const big = new File(["x"], "resume.pdf", { type: "application/pdf" });
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    await pick(big);
    expect(screen.getByText("File must be smaller than 10 MB.")).toBeTruthy();

    await pick(new File(["%PDF-1.4"], "resume.pdf", { type: "application/pdf" }));
    expect(screen.getByText("resume.pdf")).toBeTruthy();
    expect(screen.queryByText(/Only PDF|smaller than 10 MB/)).toBeNull();
  });
});

describe("JDIndexPage — nothing lost, nothing silent", () => {
  const SAVED = {
    id: "old", user_id: "u1", title: "Data Analyst", raw_text: "Data Analyst\nOld posting", parsed_skills: [],
    status: "not_applied", created_at: "2026-12-01T00:00:00Z",
  } as any;
  beforeEach(() => {
    useTailoringStore.getState().resetStore();
    useResumeStore.getState().resetStore();
    vi.clearAllMocks();
    useResumeStore.getState().setResume(
      "resume-1",
      { contact: { name: "Jane Doe", email: "jane@example.com" }, experience: [], education: [], skills: [] },
      "ats_clean",
    );
    vi.mocked(apiClient.getJds).mockResolvedValue([SAVED]);
  });

  async function paste(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.click(await screen.findByPlaceholderText(/Paste the full job posting here/));
    await user.paste(text);
  }

  // The old job, with its letters and questions, went before the new one was
  // saved: a save that then failed lost both.
  it("keeps the replaced job until the new one is saved", async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient.createJd).mockRejectedValueOnce(new Error("Can't reach the server"));
    renderWithQueryClient(<JDIndexPage />);
    await paste(user, "Data Analyst\nNew posting");
    await user.click(screen.getByRole("button", { name: /^Analyze$/ }));
    await user.click(await screen.findByRole("button", { name: /^save$/i }));
    expect(await screen.findByText(/its cover letters, interview questions/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Replace" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server");
    expect(apiClient.deleteJd).not.toHaveBeenCalled();
  });

  it("shows a failed analysis", async () => {
    useTailoringStore.getState().setJd("old", SAVED.raw_text);
    vi.mocked(apiClient.analyzeJd).mockReset().mockRejectedValueOnce(new Error("The analysis didn't finish."));
    renderWithQueryClient(<JDIndexPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Analyze$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The analysis didn't finish.");
  });

  it("asks before deleting a job, and says when it didn't work", async () => {
    const user = userEvent.setup();
    useTailoringStore.getState().setJd("old", SAVED.raw_text);
    vi.mocked(apiClient.deleteJd).mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(undefined);
    renderWithQueryClient(<JDIndexPage />);
    await user.click(await screen.findByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveTextContent("cover letters, interview questions and tailoring history");
    expect(apiClient.deleteJd).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't deleted");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // The open job is gone: analyzing again must save it anew, not answer 404.
    expect(useTailoringStore.getState().jdId).toBe("");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Job posting").value).toContain("Old posting");
  });

  it("keeps an unsaved posting while another page is open", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithQueryClient(<JDIndexPage />);
    await paste(user, "Platform Engineer, Go.");
    unmount();
    renderWithQueryClient(<JDIndexPage />);
    expect((await screen.findByLabelText<HTMLTextAreaElement>("Job posting")).value).toBe("Platform Engineer, Go.");
  });

  it("refuses a posting too long to save before asking for its name", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(<JDIndexPage />);
    await paste(user, "x".repeat(50_001));
    await user.click(screen.getByRole("button", { name: /^Analyze$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("over 50,000 characters");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when the score on screen is another resume's", async () => {
    useTailoringStore.getState().setJd("old", SAVED.raw_text);
    useTailoringStore.setState({
      profileAnalysis: { resumeId: "resume-2", atsScore: 65, matchedSkills: ["SQL"], missingSkills: [] },
    });
    renderWithQueryClient(<JDIndexPage />);
    expect(await screen.findByText(/This score is for another resume/)).toBeInTheDocument();
  });
});
