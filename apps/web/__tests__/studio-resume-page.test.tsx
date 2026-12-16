// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, render, waitFor, act, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockPush = vi.fn();
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, back: vi.fn() }),
  useSearchParams: () => searchParams,
}));

// BuilderShell pulls in the six section editors and the tailoring store.
// — irrelevant to what this file tests (whether the page fetches and applies
// an already-generated PDF on open), so it's stubbed to keep the render
// cheap and this test focused on the page's own effect wiring.
vi.mock("@/components/builder/BuilderShell", () => ({
  BuilderShell: ({ title, backLabel, onBack, onPreview }: Record<"title" | "backLabel", string> & Record<"onBack" | "onPreview", () => void>) => (
    <>
      <h1>{title}</h1>
      <button onClick={onBack}>{backLabel}</button>
      <button onClick={onPreview}>Preview</button>
    </>
  ),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getResume: vi.fn(),
    getLatestResumePdf: vi.fn(),
    updateResume: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock("@/lib/career-profile-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/career-profile-client")>();
  return { ...actual, getCareerProfile: vi.fn().mockResolvedValue(null) };
});
vi.mock("@/lib/photo-upload", () => ({ uploadResumePhoto: vi.fn(), uploadProfilePhoto: vi.fn() }));

// Moved into the chrome-free (builder) route group; the URL is unchanged.
import StudioResumePage from "../app/(builder)/studio/[resumeId]/page";
import { apiClient } from "../lib/api-client";
import { useResumeStore } from "../stores/resume-store";
import { useTailoringStore } from "../stores/tailoring-store";

const SAMPLE_CONTENT = {
  contact: { name: "Jane Doe", email: "jane@example.com" },
  experience: [],
  education: [],
  skills: [],
};

function makeResume(overrides: Record<string, unknown> = {}) {
  return {
    id: "resume-1",
    user_id: "user-1",
    title: "My Resume",
    template_id: "ats_clean",
    content: SAMPLE_CONTENT,
    line_spacing: 1.25,
    paragraph_spacing: 12,
    pdf_url: null,
    original_file_name: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

async function renderWithQueryClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  });
}

describe("Studio resume editor page — loading an already-generated PDF on open", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
  });

  it("fetches and shows the last-generated PDF for a resume that already has one — no 'Generate PDF' click needed", async () => {
    vi.mocked(apiClient.getResume).mockResolvedValue(
      makeResume({ pdf_url: "resumes/user-1/resume-1.pdf" }) as any
    );
    vi.mocked(apiClient.getLatestResumePdf).mockResolvedValue({
      signed_url: "https://signed.example/resume-1.pdf",
      file_name: null,
    });

    await renderWithQueryClient(
      <StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />
    );

    await waitFor(() => expect(apiClient.getLatestResumePdf).toHaveBeenCalledWith("resume-1"));
    await waitFor(() =>
      expect(useResumeStore.getState().pdfSignedUrl).toBe("https://signed.example/resume-1.pdf")
    );
    // A preview already exists for this resume — open the split pane
    // straight to it instead of requiring a "Preview" click for content
    // that's already sitting in storage.
    expect(useResumeStore.getState().previewOpen).toBe(true);
  });

  it("does not call getLatestResumePdf for a resume that has never had a PDF generated", async () => {
    vi.mocked(apiClient.getResume).mockResolvedValue(makeResume({ pdf_url: null }) as any);

    await renderWithQueryClient(
      <StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />
    );

    await waitFor(() => expect(useResumeStore.getState().resumeId).toBe("resume-1"));
    expect(apiClient.getLatestResumePdf).not.toHaveBeenCalled();
    expect(useResumeStore.getState().pdfSignedUrl).toBeNull();
    // Nothing to show yet — the split preview pane stays closed until the
    // user explicitly asks for one via the header's "Preview" button.
    expect(useResumeStore.getState().previewOpen).toBe(false);
  });

  it("does not overwrite an already-loaded preview (e.g. from a just-completed AI tailoring) by re-fetching", async () => {
    // Simulate arriving here right after tailoring already wrote a fresh
    // preview into the store, matching the guard the existing setResume
    // effect already has for this exact scenario.
    useResumeStore.getState().setResume("resume-1", SAMPLE_CONTENT, "ats_clean");
    useResumeStore.getState().setPdfSignedUrl("https://example.com/tailored-preview.pdf");

    vi.mocked(apiClient.getResume).mockResolvedValue(
      makeResume({ pdf_url: "resumes/user-1/resume-1.pdf" }) as any
    );

    await renderWithQueryClient(
      <StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />
    );

    // Give any stray effects a tick to (not) fire.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(apiClient.getLatestResumePdf).not.toHaveBeenCalled();
    expect(useResumeStore.getState().pdfSignedUrl).toBe("https://example.com/tailored-preview.pdf");
  });

  // Back used to follow the analyzer's current job, so a résumé opened from
  // the list after any analysis went "back" to that job.
  it("goes back to where it was opened from, not to the last job analyzed", async () => {
    vi.mocked(apiClient.getResume).mockResolvedValue(makeResume() as any);
    useTailoringStore.setState({ jdId: "jd-9" } as never);
    await renderWithQueryClient(<StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />);
    (await screen.findByRole("button", { name: "Back to Resumes" })).click();
    expect(mockPush).toHaveBeenLastCalledWith("/studio");
    screen.getByRole("button", { name: "Preview" }).click();
    expect(mockPush).toHaveBeenLastCalledWith("/studio/resume-1/preview?from=builder");
  });

  it("goes back to the job when it was opened from one", async () => {
    searchParams = new URLSearchParams("job=jd-1");
    try {
      vi.mocked(apiClient.getResume).mockResolvedValue(makeResume() as any);
      await renderWithQueryClient(<StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />);
      (await screen.findByRole("button", { name: "Back to job" })).click();
      expect(mockPush).toHaveBeenLastCalledWith("/jd/jd-1");
      screen.getByRole("button", { name: "Preview" }).click();
      expect(mockPush).toHaveBeenLastCalledWith("/studio/resume-1/preview?from=builder&job=jd-1");
    } finally {
      searchParams = new URLSearchParams();
    }
  });

  // Only the Studio saved the last edits on the way out; the Builder left
  // them to a queued save that then wrote whichever résumé was opened next.
  it("saves the last edits when the page is left", async () => {
    vi.mocked(apiClient.getResume).mockResolvedValue(makeResume() as any);
    await renderWithQueryClient(<StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />);
    await waitFor(() => expect(useResumeStore.getState().resumeId).toBe("resume-1"));
    act(() => useResumeStore.getState().updateContent({ summary: "Typed last." }));
    expect(apiClient.updateResume).not.toHaveBeenCalled();
    cleanup();
    expect(apiClient.updateResume).toHaveBeenCalledWith(
      "resume-1",
      expect.objectContaining({ title: "My Resume", content: expect.objectContaining({ summary: "Typed last." }) }),
    );
  });

  it("opens the photo prompt when the resume is on a photo template with no photo", async () => {
    vi.mocked(apiClient.getResume).mockResolvedValue(
      makeResume({ template_id: "ats_sidebar" }) as any,
    );
    await renderWithQueryClient(<StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />);

    await waitFor(() =>
      expect(useResumeStore.getState().photoModalOpen).toBe(true),
    );
    expect(await screen.findByText("This template needs a photo")).toBeInTheDocument();
  });

  it("does not open the prompt when the resume already has a photo", async () => {
    vi.mocked(apiClient.getResume).mockResolvedValue(
      makeResume({
        template_id: "ats_sidebar",
        content: { ...SAMPLE_CONTENT, contact: { ...SAMPLE_CONTENT.contact, photo_url: "https://sb.example/x.png" } },
      }) as any,
    );
    await renderWithQueryClient(<StudioResumePage params={Promise.resolve({ resumeId: "resume-1" })} />);
    await waitFor(() => expect(useResumeStore.getState().resumeId).toBe("resume-1"));
    expect(useResumeStore.getState().photoModalOpen).toBe(false);
  });
});
