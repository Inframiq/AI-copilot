// apps/web/__tests__/cover-letter-list-page.test.tsx
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: {
    getSubscription: vi.fn().mockRejectedValue(new Error("not needed")),
    getCoverLetter: vi.fn(),
    getCoverLetters: vi.fn().mockResolvedValue([]),
    getResumes: vi.fn().mockResolvedValue([
      { id: "resume-1", user_id: "u1", title: "Master Resume", template_id: "ats_clean", content: {}, created_at: "", updated_at: "" },
      { id: "resume-2", user_id: "u1", title: "Tailored — Acme", template_id: "ats_clean", content: {}, created_at: "", updated_at: "" },
    ]),
    getJds: vi.fn().mockResolvedValue([
      { id: "jd-1", user_id: "u1", title: "Backend Engineer", raw_text: "...", parsed_skills: [], status: "not_applied", created_at: "" },
    ]),
    getJdDetails: vi.fn(),
    generateCoverLetter: vi.fn(),
    deleteCoverLetter: vi.fn(),
  },
}));

vi.mock("@/lib/career-profile-client", () => ({
  getCareerProfile: vi.fn(),
}));

import CoverLettersPage from "../app/(app)/cover-letters/page";
import { ApiError, apiClient } from "../lib/api-client";
import { getCareerProfile } from "../lib/career-profile-client";

function renderWithQueryClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const writeButton = () => screen.getByRole("button", { name: /^Write cover letter/ });

const EMPTY_JD_DETAILS = {
  session_id: null, ats_score: null, resume_id: null, resume_title: null,
  resume_pdf_url: null, session_created_at: null, questions_total: 0, questions_practiced: 0,
};

describe("CoverLettersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(getCareerProfile).mockResolvedValue(null);
  });

  it("shows only a Job Description picker — no separate Resume dropdown to mismatch", async () => {
    renderWithQueryClient(<CoverLettersPage />);
    await screen.findByText("Backend Engineer");
    expect(screen.getByLabelText("Job Description")).toBeInTheDocument();
    expect(screen.queryByLabelText("Resume")).not.toBeInTheDocument();
  });

  it("addresses the envelope to the picked job's company", async () => {
    vi.mocked(apiClient.getJds).mockResolvedValueOnce([
      { id: "jd-1", user_id: "u1", title: "Backend Engineer", company_name: "Acme", raw_text: "...", parsed_skills: [], status: "not_applied", created_at: "" },
    ] as never);
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(EMPTY_JD_DETAILS as never);
    renderWithQueryClient(<CoverLettersPage />);
    await screen.findByText("Backend Engineer - Acme");
    expect(screen.queryByText("Acme")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Job Description"), "jd-1");
    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });

  it("shows how each letter begins, and opens it", async () => {
    vi.mocked(apiClient.getCoverLetters).mockResolvedValueOnce([
      { id: "cl-9", resume_id: "r", jd_id: "jd-1", content: "Dear Acme team,", title: "Acme letter", status: "completed", humanize_level: 50, created_at: "2026-10-01T00:00:00Z" },
    ] as never);
    renderWithQueryClient(<CoverLettersPage />);
    expect(await screen.findByText("Dear Acme team,")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acme letter" })).toHaveAttribute("href", "/cover-letters/cl-9");
  });

  it("shows an empty state when there are no saved cover letters yet", async () => {
    renderWithQueryClient(<CoverLettersPage />);
    expect(await screen.findByText(/No cover letters yet/)).toBeInTheDocument();
  });

  it("resolves and generates against the resume already tailored for the chosen JD", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue({ ...EMPTY_JD_DETAILS, resume_id: "resume-2", resume_saved: true });
    vi.mocked(apiClient.generateCoverLetter).mockResolvedValue({ cover_letter_id: "cl-1", status: "pending" });

    renderWithQueryClient(<CoverLettersPage />);
    await screen.findByText("Backend Engineer");

    await userEvent.selectOptions(screen.getByLabelText("Job Description"), "jd-1");

    expect(await screen.findByText("Tailored — Acme")).toBeInTheDocument();
    expect(screen.getByText(/tailored for this job description/)).toBeInTheDocument();

    await userEvent.click(writeButton());
    await waitFor(() =>
      expect(apiClient.generateCoverLetter).toHaveBeenCalledWith("resume-2", "jd-1", 50, undefined)
    );
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/cover-letters/cl-1"));
  });

  it("falls back to the master resume when this JD has no tailored resume saved yet", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(EMPTY_JD_DETAILS);
    vi.mocked(getCareerProfile).mockResolvedValue({ master_resume_id: "resume-1" } as any);

    renderWithQueryClient(<CoverLettersPage />);
    await screen.findByText("Backend Engineer");

    await userEvent.selectOptions(screen.getByLabelText("Job Description"), "jd-1");

    expect(await screen.findByText("Master Resume")).toBeInTheDocument();
    expect(screen.getByText(/your master resume/)).toBeInTheDocument();
  });

  it("blocks generation and explains why when neither a tailored resume nor a master resume exists", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(EMPTY_JD_DETAILS);
    vi.mocked(getCareerProfile).mockResolvedValue(null);

    renderWithQueryClient(<CoverLettersPage />);
    await screen.findByText("Backend Engineer");

    await userEvent.selectOptions(screen.getByLabelText("Job Description"), "jd-1");

    expect(await screen.findByText(/No resume is linked to this job description/)).toBeInTheDocument();
    expect(writeButton()).toBeDisabled();
  });

  it("still allows generating when the JD-details lookup itself fails, as long as a master resume exists", async () => {
    vi.mocked(apiClient.getJdDetails).mockRejectedValue(new Error("not found"));
    vi.mocked(getCareerProfile).mockResolvedValue({ master_resume_id: "resume-1" } as any);
    vi.mocked(apiClient.generateCoverLetter).mockResolvedValue({ cover_letter_id: "cl-1", status: "pending" });

    renderWithQueryClient(<CoverLettersPage />);
    await screen.findByText("Backend Engineer");

    await userEvent.selectOptions(screen.getByLabelText("Job Description"), "jd-1");
    expect(await screen.findByText("Master Resume")).toBeInTheDocument();

    await userEvent.click(writeButton());
    await waitFor(() =>
      expect(apiClient.generateCoverLetter).toHaveBeenCalledWith("resume-1", "jd-1", 50, undefined)
    );
  });

  it("shows a 'can't reach the server' banner instead of a silent empty state when the API is unreachable", async () => {
    vi.mocked(apiClient.getCoverLetters).mockRejectedValueOnce(new Error("Failed to fetch"));
    vi.mocked(apiClient.getResumes).mockRejectedValueOnce(new Error("Failed to fetch"));
    vi.mocked(apiClient.getJds).mockRejectedValueOnce(new Error("Failed to fetch"));

    renderWithQueryClient(<CoverLettersPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/can't reach the server/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("says what a letter costs before it is written, and writes one for a double press", async () => {
    vi.mocked(apiClient.getJdDetails).mockResolvedValue({ ...EMPTY_JD_DETAILS, resume_id: "resume-2", resume_saved: true });
    vi.mocked(apiClient.generateCoverLetter).mockReturnValue(new Promise(() => {}));
    renderWithQueryClient(<CoverLettersPage />);
    await userEvent.selectOptions(await screen.findByLabelText("Job Description"), "jd-1");
    await screen.findByText("Tailored — Acme");
    expect(writeButton()).toHaveTextContent("3 credits");
    await userEvent.click(screen.getByRole("button", { name: "Natural" }));
    expect(apiClient.generateCoverLetter).not.toHaveBeenCalled();
    const form = writeButton().closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(apiClient.generateCoverLetter).toHaveBeenCalledTimes(1);
    expect(apiClient.generateCoverLetter).toHaveBeenCalledWith("resume-2", "jd-1", 20, undefined);
  });

  it("never writes for one job from the resume of the job picked before it", async () => {
    vi.mocked(apiClient.getJds).mockResolvedValueOnce([
      { id: "jd-1", user_id: "u1", title: "Backend Engineer", raw_text: "...", parsed_skills: [], status: "not_applied", created_at: "" },
      { id: "jd-2", user_id: "u1", title: "Data Analyst", raw_text: "...", parsed_skills: [], status: "not_applied", created_at: "" },
    ] as never);
    vi.mocked(apiClient.getJdDetails).mockImplementation((id) =>
      id === "jd-1"
        ? Promise.resolve({ ...EMPTY_JD_DETAILS, resume_id: "resume-2", resume_saved: true })
        : new Promise(() => {}),
    );
    renderWithQueryClient(<CoverLettersPage />);
    const select = await screen.findByLabelText("Job Description");
    await userEvent.selectOptions(select, "jd-1");
    await waitFor(() => expect(writeButton()).toBeEnabled());
    await userEvent.selectOptions(select, "jd-2");
    expect(writeButton()).toBeDisabled();
    expect(screen.queryByText("Tailored — Acme")).toBeNull();
  });

  it("shows the letter left before it was saved, until it is saved or gone", async () => {
    const draft = { id: "cl-5", resume_id: "r", jd_id: "jd-1", content: "Dear team,", title: "Left behind", status: "completed", humanize_level: 50, created_at: "2026-10-01T00:00:00Z", saved_at: null };
    localStorage.setItem("kripax-letter-draft", "cl-5");
    vi.mocked(apiClient.getCoverLetter).mockResolvedValueOnce(draft as never);
    const first = renderWithQueryClient(<CoverLettersPage />);
    expect(await screen.findByRole("link", { name: "Left behind" })).toHaveAttribute("href", "/cover-letters/cl-5");
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    first.unmount();

    vi.mocked(apiClient.getCoverLetter).mockRejectedValueOnce(new ApiError(404, "Cover letter not found"));
    renderWithQueryClient(<CoverLettersPage />);
    expect(await screen.findByText(/No cover letters yet/)).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem("kripax-letter-draft")).toBeNull());
  });

  it("points at the letter a job already has", async () => {
    vi.mocked(apiClient.getCoverLetters).mockResolvedValueOnce([
      { id: "cl-9", resume_id: "r", jd_id: "jd-1", content: "x", title: "Acme letter", status: "completed", humanize_level: 50, created_at: "2026-10-01T00:00:00Z" },
    ] as never);
    vi.mocked(apiClient.getJdDetails).mockResolvedValue(EMPTY_JD_DETAILS);
    renderWithQueryClient(<CoverLettersPage />);
    await userEvent.selectOptions(await screen.findByLabelText("Job Description"), "jd-1");
    expect(screen.getByRole("link", { name: "Open it" })).toHaveAttribute("href", "/cover-letters/cl-9");
  });

  it("names each letter, and deletes one only after a confirm", async () => {
    vi.mocked(apiClient.getCoverLetters).mockResolvedValueOnce([
      { id: "cl-1", resume_id: "r1", jd_id: "jd-1", tailoring_session_id: null, content: "x", humanize_level: 50,
        pdf_url: null, status: "completed", created_at: "2026-01-01T00:00:00Z", saved_at: "2026-01-01T00:00:00Z",
        title: "Cover letter — Backend Engineer" },
      { id: "cl-2", resume_id: "r1", jd_id: "jd-1", tailoring_session_id: null, content: "x", humanize_level: 50,
        pdf_url: null, status: "completed", created_at: "2026-01-02T00:00:00Z", saved_at: "2026-01-02T00:00:00Z",
        title: "Cover letter — Backend Engineer (2)" },
    ]);
    vi.mocked(apiClient.deleteCoverLetter).mockResolvedValue(undefined);
    renderWithQueryClient(<CoverLettersPage />);

    expect(await screen.findByText("Cover letter — Backend Engineer (2)")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Delete letter" })[1]);
    // Nothing is deleted on the first click.
    expect(apiClient.deleteCoverLetter).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(apiClient.deleteCoverLetter).toHaveBeenCalledWith("cl-2"));
    await waitFor(() => expect(screen.queryByText("Cover letter — Backend Engineer (2)")).not.toBeInTheDocument());
    expect(screen.getByText("Cover letter — Backend Engineer")).toBeInTheDocument();
  });

  it("keeps the letter when the delete is cancelled", async () => {
    vi.mocked(apiClient.getCoverLetters).mockResolvedValueOnce([
      { id: "cl-1", resume_id: "r1", jd_id: "jd-1", tailoring_session_id: null, content: "x", humanize_level: 50,
        pdf_url: null, status: "completed", created_at: "2026-01-01T00:00:00Z", saved_at: "2026-01-01T00:00:00Z",
        title: "Cover letter — Backend Engineer" },
    ]);
    renderWithQueryClient(<CoverLettersPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete letter" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(apiClient.deleteCoverLetter).not.toHaveBeenCalled();
    expect(screen.getByText("Cover letter — Backend Engineer")).toBeInTheDocument();
  });
});
