// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, act, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const push = vi.fn();
const replace = vi.fn();
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => searchParams,
}));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: {
    renderResumeHtml: vi.fn(async () => ({
      html: '<p data-field="summary">Old summary.</p>',
    })),
    generatePdf: vi.fn(async () => ({ signed_url: "u", underfilled: false })),
    generateJdPrepQuestions: vi.fn(async () => ({ session_id: "sess-9", questions_total: 10 })),
    getJd: vi.fn(async () => ({ id: "jd1", title: "Platform Engineer", tailored_resume_id: null })),
    getJds: vi.fn(async () => []),
    getResumes: vi.fn(async () => []),
    getLatestSession: vi.fn(async () => ({ session_id: null })),
    updateResume: vi.fn(async (id: string) => ({ id, updated_at: "2026-12-05T10:00:00Z" })),
    getJdCoverLetter: vi.fn(async () => ({ cover_letter_id: null, status: null, created_at: null })),
    generateCoverLetter: vi.fn(async () => ({ cover_letter_id: "cl-1" })),
    getJdDetails: vi.fn(async () => ({
      session_id: "sess-9", questions_total: 0, questions_practiced: 0, questions_session_id: null,
      resume_saved: true,
    })),
    getSubscription: vi.fn(async () => ({ credits_remaining: 40, costs: { prep_questions: 10 } })),
    atsCheck: vi.fn(async () => ({ text: "", page_count: 1, findings: [], locked: true, more: 2 })),
    atsScore: vi.fn(),
    getPlans: vi.fn(async () => ({ plans: [] })),
    getResume: vi.fn(async () => ({
      id: "r1", content: { contact: {}, summary: "Fetched.", experience: [], education: [], skills: [] },
      template_id: "ats_clean", line_spacing: 1.25, paragraph_spacing: 12,
      font_choice: "sans", accent_color: null,
    })),
  },
}));

// <PhotoPrompt> looks the user's profile photo up to offer "use the one you
// already have". Stubbed to "no photo on file" by default; the tests that
// care override it.
vi.mock("@/lib/career-profile-client", () => ({
  getCareerProfile: vi.fn(async () => null),
  upsertCareerProfile: vi.fn(async () => ({})),
}));

import StudioPreviewPage from "../app/(builder)/studio/[resumeId]/preview/page";
import { useResumeStore } from "../stores/resume-store";
import { useTailoringStore } from "../stores/tailoring-store";
import { usePrepQuestionsStore } from "../stores/prep-questions-store";
import { apiClient } from "../lib/api-client";

// Some tests swap these on the store; resetStore leaves functions alone.
const { saveNow: realSaveNow, saveDraftToJd: realSaveDraftToJd } = useResumeStore.getState();

// The page reads route params with use(), which suspends. Flushing inside
// act() is how the sibling route test handles the same thing.
async function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <QueryClientProvider client={qc}>
        <StudioPreviewPage params={Promise.resolve({ resumeId: "r1" })} />
      </QueryClientProvider>,
    );
  });
  return result;
}

describe("Studio preview page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: null } as never);
    useResumeStore.setState({ saveNow: realSaveNow, saveDraftToJd: realSaveDraftToJd });
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
    usePrepQuestionsStore.setState({ pending: {}, errors: {}, offer: null });
    useResumeStore.setState({
      resumeId: "r1",
      content: {
        contact: {}, summary: "Old summary.", experience: [], education: [], skills: [],
      },
    } as never);
  });

  it("renders the document from the server", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
  });

  it("goes back to the builder without losing state", async () => {
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /back to builder/i }));
    fireEvent.click(screen.getByRole("button", { name: /back to builder/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1"));
  });

  it("writes an inline edit back to the store", async () => {
    const { container } = await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
    const host = await waitFor(() => {
      const el = container.querySelector("[data-canvas]") as HTMLElement;
      if (!el?.shadowRoot?.querySelector("[data-field]")) throw new Error("not yet");
      return el;
    });
    const node = host.shadowRoot!.querySelector("[data-field]") as HTMLElement;
    node.textContent = "New summary.";
    fireEvent.blur(node);
    await waitFor(() =>
      expect(useResumeStore.getState().content?.summary).toBe("New summary."),
    );
  });

  it("removes a point emptied on the résumé, instead of leaving its bullet", async () => {
    useResumeStore.setState({
      content: {
        contact: {}, summary: "", education: [], skills: [],
        experience: [{ company: "Acme", title: "Engineer", start: "", end: "", bullets: ["One", "Two", "Three"] }],
      },
    } as never);
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValue({
      html: '<table class="bullets"><tr><td data-field="experience.0.bullets.1" data-field-rich>Two</td></tr></table>',
    } as never);
    const { container } = await renderPage();
    const node = await waitFor(() => {
      const el = container.querySelector("[data-canvas]")?.shadowRoot?.querySelector<HTMLElement>("[data-field]");
      if (!el) throw new Error("not yet");
      return el;
    });
    // What a browser leaves in an emptied editable line.
    node.innerHTML = "<br>";
    fireEvent.blur(node);
    await waitFor(() =>
      expect(useResumeStore.getState().content?.experience[0].bullets).toEqual(["One", "Three"]),
    );
  });

  it("removes an entry from the résumé, and Undo puts it back", async () => {
    const education = [
      { degree: "BS", institution: "State", year: "1990" },
      { degree: "", institution: "", year: "" },
    ];
    useResumeStore.setState({
      content: { contact: {}, summary: "Old summary.", experience: [], education, skills: [] },
    } as never);
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValue({
      html: '<div><span data-field="education.0.degree">BS</span></div>',
    } as never);
    const { container } = await renderPage();
    const remove = await waitFor(() => {
      const el = container.querySelector("[data-canvas]")?.shadowRoot?.querySelector<HTMLElement>("button[data-studio-remove]");
      if (!el) throw new Error("not yet");
      return el;
    });
    act(() => remove.click());
    expect(useResumeStore.getState().content?.education).toEqual([education[1]]);
    expect(screen.getByText(/Education entry removed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(useResumeStore.getState().content?.education).toEqual(education);
    expect(screen.queryByText(/Education entry removed/)).toBeNull();
  });

  it("exports through the existing PDF path", async () => {
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
    fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
    await waitFor(() => expect(apiClient.generatePdf).toHaveBeenCalled());
  });

  // Regression: Export generated the PDF and threw the link away — the
  // button spun, then nothing downloaded. The deleted workbench used to
  // fetch the file and save it; that step never made it to this page.
  // The user, 2026-12-08: a résumé of just the header doesn't go out, and
  // no summary is written for it from nothing.
  it("won't export a résumé with nothing below the header", async () => {
    useResumeStore.setState({
      content: { contact: { name: "Jane Doe" }, summary: "", experience: [], education: [], skills: [] },
    } as never);
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
    fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
    expect(await screen.findByText(/Nothing below the header yet/)).toBeInTheDocument();
    expect(apiClient.generatePdf).not.toHaveBeenCalled();
  });

  it("downloads the PDF, named after the candidate", async () => {
    useResumeStore.setState({
      content: { contact: { name: "Jane Doe" }, summary: "", experience: [], education: [], skills: ["Java"] },
    } as never);
    const fetchMock = vi.fn(async () => new Response("%PDF", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const createUrl = vi.fn(() => "blob:resume");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }));
    const downloads: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    try {
      await renderPage();
      await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
      fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
      await waitFor(() => expect(click).toHaveBeenCalled());
      expect(fetchMock).toHaveBeenCalledWith("u");
      expect(downloads).toEqual(["Jane-Doe-Resume.pdf"]);
      expect(revokeUrl).toHaveBeenCalledWith("blob:resume");
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("saves an unsaved tailored draft to its JD before exporting it", async () => {
    // Exporting a draft means it is the version going out: it is saved to the
    // JD first and the PDF comes from the saved copy, then the Studio
    // switches to that copy and asks about interview questions.
    const order: string[] = [];
    const saveDraftToJd = vi.fn(async () => { order.push("save"); return "saved-1"; });
    useResumeStore.setState({ draftJdId: "jd1", saveDraftToJd } as never);
    useTailoringStore.setState({ sessionId: "sess-9" } as never);
    vi.mocked(apiClient.generatePdf).mockImplementationOnce(async () => {
      order.push("pdf");
      return { signed_url: "data:application/pdf;base64,JVBERg==", underfilled: false };
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      await renderPage();
      await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
      fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/saved-1/preview?done=exported"));
      // The job is done with: the analyzer opens empty next.
      expect(useTailoringStore.getState().jobDone).toBe(true);
      expect(order).toEqual(["save", "pdf"]);
      // Questions cost credits: asked about once the PDF is down, never made
      // unasked. A yes makes them for the run reviewed.
      expect(apiClient.generateJdPrepQuestions).not.toHaveBeenCalled();
      const offer = await screen.findByRole("dialog", { name: /make interview questions/i });
      fireEvent.click(within(offer).getByRole("button", { name: /make questions · 10 credits/i }));
      await waitFor(() => expect(apiClient.generateJdPrepQuestions).toHaveBeenCalledWith("jd1", "sess-9"));
      expect(vi.mocked(apiClient.generatePdf).mock.calls[0][0]).toBe("saved-1");
      expect(click).toHaveBeenCalled();
    } finally {
      click.mockRestore();
    }
  });

  // After Save to JD or Export the journey goes on to the cover letter,
  // instead of ending at a way back.
  it("offers the cover letter next, written from the résumé just saved", async () => {
    searchParams = new URLSearchParams("done=saved");
    useTailoringStore.setState({ jdId: "jd1" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    await renderPage();
    const next = await screen.findByRole("region", { name: /next steps/i });
    expect(within(next).getByText(/next, the cover letter/i)).toBeTruthy();
    fireEvent.click(within(next).getByRole("button", { name: /write cover letter/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/cover-letters/cl-1"));
    expect(apiClient.generateCoverLetter).toHaveBeenCalledWith("r1", "jd1", 50, undefined);
  });

  it("asks about interview questions from Next steps when the job has none — a 'Not now' isn't final", async () => {
    searchParams = new URLSearchParams("done=saved");
    useTailoringStore.setState({ jdId: "jd1", sessionId: "sess-9" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    await renderPage();
    const next = await screen.findByRole("region", { name: /next steps/i });
    await waitFor(() => expect(apiClient.getJdDetails).toHaveBeenCalledWith("jd1"));

    fireEvent.click(within(next).getByRole("button", { name: /interview questions/i }));

    expect(await screen.findByRole("dialog", { name: /make interview questions/i })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect(apiClient.generateJdPrepQuestions).not.toHaveBeenCalled();
  });

  // Regression (user, 2026-12-07): after "Make questions" the offer closed
  // and nothing on the Studio changed, so the click looked lost.
  it("shows the questions being made, then the failure, on Next steps", async () => {
    searchParams = new URLSearchParams("done=saved");
    useTailoringStore.setState({ jdId: "jd1", sessionId: "sess-9" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    let fail: (e: Error) => void = () => {};
    vi.mocked(apiClient.generateJdPrepQuestions).mockReturnValueOnce(
      new Promise((_, reject) => { fail = reject; }) as never,
    );
    await renderPage();
    const next = await screen.findByRole("region", { name: /next steps/i });
    await waitFor(() => expect(apiClient.getJdDetails).toHaveBeenCalledWith("jd1"));

    fireEvent.click(within(next).getByRole("button", { name: /interview questions/i }));
    fireEvent.click(await screen.findByRole("button", { name: /make questions/i }));

    expect(await within(next).findByRole("button", { name: /preparing questions/i })).toBeTruthy();
    await act(async () => fail(new Error("The model is busy. Try again.")));
    expect(await within(next).findByText("The model is busy. Try again.")).toBeTruthy();
    expect(within(next).queryByRole("button", { name: /preparing/i })).toBeNull();
  });

  it("opens the job's questions from Next steps when it has a set", async () => {
    searchParams = new URLSearchParams("done=saved");
    useTailoringStore.setState({ jdId: "jd1" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    vi.mocked(apiClient.getJdDetails).mockResolvedValue({
      session_id: "sess-9", questions_total: 9, questions_practiced: 0, questions_session_id: "sess-9", resume_saved: true,
    } as never);
    await renderPage();
    const next = await screen.findByRole("region", { name: /next steps/i });
    await waitFor(() => expect(apiClient.getJdDetails).toHaveBeenCalled());
    await act(async () => {});

    fireEvent.click(within(next).getByRole("button", { name: /open interview questions/i }));

    expect(push).toHaveBeenCalledWith("/interview?jd=jd1");
  });

  it("opens the job's cover letter rather than writing a second one", async () => {
    searchParams = new URLSearchParams("done=saved");
    useTailoringStore.setState({ jdId: "jd1" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    vi.mocked(apiClient.getJdCoverLetter).mockResolvedValueOnce(
      { cover_letter_id: "cl-old", status: "completed", created_at: "" } as never,
    );
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /open cover letter/i }));
    expect(push).toHaveBeenCalledWith("/cover-letters/cl-old");
    expect(apiClient.generateCoverLetter).not.toHaveBeenCalled();
  });

  it("shows no next step before anything is saved or exported", async () => {
    useTailoringStore.setState({ jdId: "jd1" } as never);
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: /next steps/i })).toBeNull();
  });

  it("exports nothing when saving the draft first fails, and says why", async () => {
    const saveDraftToJd = vi.fn(async () => { throw new Error("offline"); });
    useResumeStore.setState({ draftJdId: "jd1", saveDraftToJd } as never);
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
    fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
    expect(await screen.findByText(/couldn't save it to the job first - offline/i)).toBeTruthy();
    expect(apiClient.generatePdf).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("saves pending edits before exporting, so the PDF matches the page", async () => {
    const order: string[] = [];
    const saveNow = vi.fn(async () => { order.push("save"); });
    useResumeStore.setState({ saveNow, isDirty: true } as never);
    vi.mocked(apiClient.generatePdf).mockImplementationOnce(async () => {
      order.push("pdf");
      return { signed_url: "u", underfilled: false };
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("%PDF")));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      await renderPage();
      await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
      fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
      await waitFor(() => expect(order).toEqual(["save", "pdf"]));
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  // Regression (tester, 2026-12-05): "Save to JD works only occasionally".
  // After the first save it read "Saved to JD" for good, so later edits had
  // no Save and no sign of whether their autosave landed.
  describe("Save to JD on the job's saved copy", () => {
    async function canvasField(container: HTMLElement) {
      return waitFor(() => {
        const el = container.querySelector("[data-canvas]")?.shadowRoot?.querySelector<HTMLElement>("[data-field]");
        if (!el) throw new Error("not yet");
        return el;
      });
    }

    beforeEach(() => {
      vi.mocked(apiClient.renderResumeHtml).mockResolvedValue({ html: '<p data-field="summary">Old summary.</p>' } as never);
      useTailoringStore.setState({ jdId: "jd1" } as never);
      vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r1" } as never);
    });

    it("is the button again while an edit isn't saved, and writes it at once", async () => {
      const { container } = await renderPage();
      expect(await screen.findByRole("button", { name: "Saved to JD" })).toBeTruthy();

      const node = await canvasField(container);
      node.textContent = "New summary.";
      fireEvent.blur(node);
      const save = await screen.findByRole("button", { name: "Save to JD" });
      expect(apiClient.updateResume).not.toHaveBeenCalled();

      fireEvent.click(save);
      await waitFor(() =>
        expect(apiClient.updateResume).toHaveBeenCalledWith(
          "r1", expect.objectContaining({ content: expect.objectContaining({ summary: "New summary." }) }),
        ),
      );
      expect(await screen.findByRole("button", { name: "Saved to JD" })).toBeTruthy();
    });

    // Regression (user, 2026-12-07): Save to JD and Export "glitched". A
    // press on any header control right after typing commits the edit, and
    // the status line used to become a wider button mid-click, moving the
    // controls (Export partly off a 1024px screen) so the click was lost.
    it("is one button in every state, so a press never lands on a moved control", async () => {
      const { container } = await renderPage();
      const saved = await screen.findByRole("button", { name: "Saved to JD" });
      const node = await canvasField(container);
      node.textContent = "New summary.";
      fireEvent.blur(node);
      const unsaved = await screen.findByRole("button", { name: "Save to JD" });
      expect(unsaved).toBe(saved);
    });

    it("reads unsaved while a point is still being typed in", async () => {
      const { container } = await renderPage();
      await screen.findByRole("button", { name: "Saved to JD" });
      const node = await canvasField(container);
      node.textContent = "New summ";
      node.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      expect(await screen.findByRole("button", { name: "Save to JD" })).toBeTruthy();
      expect(apiClient.updateResume).not.toHaveBeenCalled();
    });

    it("says why when the save is refused, instead of reading saved", async () => {
      vi.mocked(apiClient.updateResume).mockRejectedValueOnce(new Error("offline"));
      const { container } = await renderPage();
      const node = await canvasField(container);
      node.textContent = "New summary.";
      fireEvent.blur(node);
      fireEvent.click(await screen.findByRole("button", { name: "Save to JD" }));
      expect(await screen.findByText(/couldn't save: offline/i)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Saved to JD" })).toBeNull();
      expect(screen.getByRole("button", { name: "Save to JD" })).toBeTruthy();
    });

    it("finds its job from the résumé when the analyzer holds another", async () => {
      useTailoringStore.setState({ jdId: "jd-other" } as never);
      vi.mocked(apiClient.getJds).mockResolvedValueOnce([
        { id: "jd-other", tailored_resume_id: null },
        { id: "jd1", tailored_resume_id: "r1" },
      ] as never);
      vi.mocked(apiClient.getJd).mockImplementation(async (id: string) =>
        ({ id, title: "Platform Engineer", tailored_resume_id: id === "jd1" ? "r1" : null }) as never,
      );
      await renderPage();
      expect(await screen.findByRole("button", { name: "Saved to JD" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /back to analyzer/i }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/jd"));
    });

    it("writes the last edit before its Back leaves", async () => {
      const { container } = await renderPage();
      const node = await canvasField(container);
      node.textContent = "New summary.";
      fireEvent.blur(node);
      fireEvent.click(await screen.findByRole("button", { name: /back to analyzer/i }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/jd"));
      expect(apiClient.updateResume).toHaveBeenCalledWith(
        "r1", expect.objectContaining({ content: expect.objectContaining({ summary: "New summary." }) }),
      );
    });

    // The user, 2026-12-14: Back led to the job's analysis once the résumé
    // was saved or exported, past the points it was made from.
    it("goes back to the points it was made from, while they are there", async () => {
      useTailoringStore.setState({ pendingContent: { summary: "x" }, runResumeId: "master-1" } as never);
      await renderPage();
      await screen.findByRole("button", { name: "Saved to JD" });
      fireEvent.click(screen.getByRole("button", { name: /back to review/i }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/master-1/review"));
    });

    it("never opens another job's points", async () => {
      useTailoringStore.setState({ jdId: "jd-other", pendingContent: { summary: "x" }, runResumeId: "master-1" } as never);
      vi.mocked(apiClient.getJds).mockResolvedValueOnce([{ id: "jd1", tailored_resume_id: "r1" }] as never);
      await renderPage();
      await screen.findByRole("button", { name: "Saved to JD" });
      fireEvent.click(screen.getByRole("button", { name: /back to analyzer/i }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/jd"));
    });

    it("writes an edit still waiting on a refresh, and the browser asks", async () => {
      const { container } = await renderPage();
      const node = await canvasField(container);
      node.textContent = "New summary.";
      fireEvent.blur(node);
      await screen.findByRole("button", { name: "Save to JD" });
      const leave = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(leave);
      expect(leave.defaultPrevented).toBe(true);
      await waitFor(() => expect(apiClient.updateResume).toHaveBeenCalledWith(
        "r1", expect.objectContaining({ content: expect.objectContaining({ summary: "New summary." }) }),
      ));
      // Saved: nothing left to ask about.
      await screen.findByRole("button", { name: "Saved to JD" });
      const again = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(again);
      expect(again.defaultPrevented).toBe(false);
    });

    it("writes an edit still waiting when the Studio closes", async () => {
      const { container, unmount } = await renderPage();
      const node = await canvasField(container);
      node.textContent = "New summary.";
      fireEvent.blur(node);
      expect(apiClient.updateResume).not.toHaveBeenCalled();
      unmount();
      await waitFor(() => expect(apiClient.updateResume).toHaveBeenCalledWith(
        "r1", expect.objectContaining({ content: expect.objectContaining({ summary: "New summary." }) }),
      ));
    });
  });

  // A tap on a button doesn't always take the focus (Safari, iPhones), so a
  // field still being typed in never reported its edit, and Save to JD wrote
  // the draft without it.
  it("saves the draft with the field still being typed in", async () => {
    const saveDraftToJd = vi.fn(async () => {
      expect(useResumeStore.getState().content?.summary).toBe("Typed, not left.");
      return "saved-1";
    });
    useResumeStore.setState({ draftJdId: "jd1", saveDraftToJd } as never);
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValue({ html: '<p data-field="summary">Old summary.</p>' } as never);
    const { container } = await renderPage();
    const node = await waitFor(() => {
      const el = container.querySelector("[data-canvas]")?.shadowRoot?.querySelector<HTMLElement>("[data-field]");
      if (!el) throw new Error("not yet");
      return el;
    });
    node.setAttribute("tabindex", "0");
    node.focus();
    node.textContent = "Typed, not left.";
    fireEvent.click(await screen.findByRole("button", { name: "Save to JD" }));
    await waitFor(() => expect(saveDraftToJd).toHaveBeenCalled());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/saved-1/preview?done=saved"));
  });

  it("starts in edit mode so the document is immediately editable", async () => {
    await renderPage();
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /edit/i }).getAttribute("aria-selected")).toBe("true"),
    );
  });

  it("shows a loading state while the document renders", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockImplementationOnce(
      () => new Promise(() => {}),
    );
    await renderPage();
    expect(screen.getByText(/laying out your résumé/i)).toBeTruthy();
  });

  it("surfaces a render failure instead of a blank page", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockRejectedValueOnce(new Error("boom"));
    await renderPage();
    await waitFor(() => screen.getByText(/couldn.t render/i));
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
  });

  it("recovers when the retry succeeds", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockRejectedValueOnce(new Error("boom"));
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /try again/i }));
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(screen.queryByText(/couldn.t render/i)).toBeNull());
  });

  it("says so when the résumé loads but has nothing in it", async () => {
    // A null store no longer means "nothing to preview" — it means "not
    // fetched yet", and the page fetches. The empty notice is now for a
    // résumé that really is empty.
    useResumeStore.getState().resetStore();
    vi.mocked(apiClient.getResume).mockResolvedValueOnce({
      id: "r1", content: null, template_id: "ats_clean", line_spacing: 1.25,
      paragraph_spacing: 12, font_choice: "sans", accent_color: null,
    } as never);
    await renderPage();
    await waitFor(() => expect(screen.getByText(/nothing to preview/i)).toBeTruthy());
    expect(apiClient.renderResumeHtml).not.toHaveBeenCalled();
  });

  it("writes a missing summary and shows it before the export goes out", async () => {
    const before = useResumeStore.getState();
    const writeSummary = vi.fn(async () => ({ summary: "Engineer at Acme.", problems: [] }));
    (apiClient as unknown as Record<string, unknown>).writeSummary = writeSummary;
    try {
      useResumeStore.setState({
        isDirty: false,
        content: {
          contact: { name: "Jane", email: "j@x.com" }, education: [], skills: [],
          experience: [{ company: "Acme", title: "Engineer", start: "2020", bullets: [] }],
        },
      });
      await renderPage();
      await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
      expect(screen.getByTestId("summary-cost").textContent).toMatch(/Exporting writes the missing summary: uses 3 credits/);
      expect(writeSummary).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
      await screen.findByText(/wrote the missing professional summary/i);
      expect(useResumeStore.getState().content?.summary).toBe("Engineer at Acme.");
      expect(screen.queryByTestId("summary-cost")).toBeNull();
      expect(apiClient.generatePdf).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
      await waitFor(() => expect(apiClient.generatePdf).toHaveBeenCalled());
      expect(writeSummary).toHaveBeenCalledTimes(1);
    } finally {
      delete (apiClient as unknown as Record<string, unknown>).writeSummary;
      useResumeStore.setState(before);
    }
  });

  it("surfaces an export failure rather than swallowing it", async () => {
    vi.mocked(apiClient.generatePdf).mockRejectedValueOnce(new Error("no credits"));
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /export pdf/i }));
    fireEvent.click(screen.getByRole("button", { name: /export pdf/i }));
    await waitFor(() => screen.getByRole("alert"));
    expect(screen.getByRole("alert").textContent).toMatch(/no credits/i);
    // and the button comes back, so the export is retryable
    expect(
      screen.getByRole("button", { name: /export pdf/i }).hasAttribute("disabled"),
    ).toBe(false);
  });

  // Back is path-specific: arriving from the JD Analyzer, the Builder's six
  // sections were never part of the journey, so sending you there is a
  // detour into work you did not ask for.
  it("goes back to the review when the journey started at a JD", async () => {
    useTailoringStore.setState({ jdId: "jd1" } as never);
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /back to review/i }));
    fireEvent.click(screen.getByRole("button", { name: /back to review/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1/review"));
  });

  it("asks before its own Back drops an unsaved tailored draft, and stays on Cancel", async () => {
    useTailoringStore.setState({ jdId: "jd1" } as never);
    useResumeStore.setState({ draftJdId: "jd1" } as never);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      await renderPage();
      await waitFor(() => screen.getByRole("button", { name: /back to review/i }));
      fireEvent.click(screen.getByRole("button", { name: /back to review/i }));
      expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/isn't saved. Leave without saving\?/));
      await new Promise((r) => setTimeout(r, 50));
      expect(push).not.toHaveBeenCalled();

      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: /back to review/i }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1/review"));
    } finally {
      confirm.mockRestore();
    }
  });

  // The six-section Builder belongs to résumés built there. Tailoring an
  // existing résumé against a JD is a different journey, and the Builder was
  // never part of it — offering it here invites a detour into work the user
  // deliberately skipped. Everything on the page is editable in place anyway,
  // contact details included, so nothing is out of reach without it.
  it("does not offer the Builder on the JD path", async () => {
    useTailoringStore.setState({ jdId: "jd1" } as never);
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /back to review/i }));
    expect(screen.queryByRole("button", { name: /edit full/i })).toBeNull();
  });

  it("does not duplicate it on the builder path either", async () => {
    // "Back to Builder" is already that control, to the same route.
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /back to builder/i }));
    expect(screen.queryByRole("button", { name: /edit full/i })).toBeNull();
  });

  it("goes back to the builder when there is no JD", async () => {
    useTailoringStore.setState({ jdId: null, jdText: "" } as never);
    await renderPage();
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: /back to builder/i })));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1"));
  });

  it("goes back to the Builder when its Preview led here, whatever job was analyzed before", async () => {
    useTailoringStore.setState({ jdId: "jd1" } as never);
    searchParams = new URLSearchParams("from=builder&job=jd-7");
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Back to Builder" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1?job=jd-7"));
  });

  describe("saving a résumé of its own", () => {
    beforeEach(() => useResumeStore.setState({ title: "Analyst CV", updatedAt: "2026-12-05T09:00:00Z" } as never));

    it("shows its name and saves into the same résumé, saying so", async () => {
      await renderPage();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Analyst CV");
      act(() => useResumeStore.getState().updateContent({ summary: "New." }));
      fireEvent.click(screen.getByRole("button", { name: "Save Resume" }));
      expect(await screen.findByText("Resume saved successfully")).toBeInTheDocument();
      expect(apiClient.updateResume).toHaveBeenCalledTimes(1);
      expect(apiClient.updateResume).toHaveBeenCalledWith("r1", expect.objectContaining({ title: "Analyst CV" }));
      // Nothing new to write: said again, not sent again.
      fireEvent.click(screen.getByRole("button", { name: "Save Resume" }));
      await act(async () => {});
      expect(apiClient.updateResume).toHaveBeenCalledTimes(1);
    });

    it("says why when a save fails, and never that it worked", async () => {
      vi.mocked(apiClient.updateResume).mockRejectedValueOnce(new Error("Couldn't reach the server."));
      vi.spyOn(console, "error").mockImplementationOnce(() => {});
      await renderPage();
      act(() => useResumeStore.getState().updateContent({ summary: "New." }));
      fireEvent.click(screen.getByRole("button", { name: "Save Resume" }));
      expect(await screen.findByText(/Couldn't save: Couldn't reach the server/)).toBeInTheDocument();
      expect(screen.queryByText("Resume saved successfully")).toBeNull();
      expect(useResumeStore.getState().isDirty).toBe(true);
    });

    it("is renamed from its title", async () => {
      await renderPage();
      fireEvent.click(screen.getByRole("button", { name: /Analyst CV/ }));
      const box = screen.getByRole("textbox", { name: "Resume name" });
      fireEvent.change(box, { target: { value: "Retail analyst" } });
      fireEvent.keyDown(box, { key: "Enter" });
      await waitFor(() =>
        expect(apiClient.updateResume).toHaveBeenCalledWith("r1", expect.objectContaining({ title: "Retail analyst" })),
      );
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Retail analyst");
      // Escape and an empty name leave it alone.
      for (const [value, key] of [["Other", "Escape"], ["  ", "Enter"]]) {
        fireEvent.click(screen.getByRole("button", { name: /Retail analyst/ }));
        fireEvent.change(screen.getByRole("textbox", { name: "Resume name" }), { target: { value } });
        fireEvent.keyDown(screen.getByRole("textbox", { name: "Resume name" }), { key });
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Retail analyst");
      }
    });
  });

  // Saving a job's new draft replaces its saved copy, name and all.
  it("keeps the name the user gave a job's copy when the job is tailored again", async () => {
    vi.mocked(apiClient.getJd).mockResolvedValue({ id: "jd1", title: "Platform Engineer", tailored_resume_id: "r7" } as never);
    vi.mocked(apiClient.getResumes).mockResolvedValue([{ id: "r7", title: "My Acme one" }] as never);
    const saveDraftToJd = vi.fn(async () => "r7");
    useResumeStore.setState({ draftJdId: "jd1", title: null, saveDraftToJd } as never);
    await renderPage();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("My Acme one"));
    fireEvent.click(screen.getByRole("button", { name: "Save to JD" }));
    await waitFor(() => expect(saveDraftToJd).toHaveBeenCalledWith("My Acme one"));
  });

  it("offers formatting while editing — beside the document, or above it where there is no gutter", async () => {
    await renderPage();
    // Both are rendered and CSS shows one: the gutter's from xl, the bar above
    // the page below it (phones included). jsdom applies no breakpoints.
    await waitFor(() => expect(screen.getAllByRole("toolbar", { name: /formatting/i })).toHaveLength(2));
    const [gutter, above] = screen.getAllByRole("toolbar", { name: /formatting/i });
    expect(gutter.getAttribute("aria-orientation")).toBe("vertical");
    expect(gutter.className).toContain("hidden xl:flex");
    expect(above.getAttribute("aria-orientation")).toBe("horizontal");
    expect(above.className).toContain("xl:hidden");
    expect(screen.getAllByRole("button", { name: /bold/i })).toHaveLength(2);
  });

  it("hides formatting in preview, where nothing is editable", async () => {
    await renderPage();
    await waitFor(() => screen.getByRole("tab", { name: /preview/i }));
    fireEvent.click(screen.getByRole("tab", { name: /preview/i }));
    await waitFor(() =>
      expect(screen.queryByRole("toolbar", { name: /formatting/i })).toBeNull(),
    );
  });

  it("offers the template picker on the JD path too", async () => {
    useTailoringStore.setState({ jdId: "jd1" } as never);
    await renderPage();
    await waitFor(() => screen.getByRole("button", { name: /template/i }));
    fireEvent.click(screen.getByRole("button", { name: /template/i }));
    expect(screen.getByRole("radio", { name: "Minimal" })).toBeTruthy();
  });

  it("keeps the template picker available in preview as well as edit", async () => {
    await renderPage();
    await waitFor(() => screen.getByRole("tab", { name: /preview/i }));
    fireEvent.click(screen.getByRole("tab", { name: /preview/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /template/i })).toBeTruthy());
  });

  // Picking a photo template without a photo is a 409 with a clear reason.
  // "We couldn't render your résumé" would send the user hunting for a fault
  // that is really a one-line fix they can make themselves.
  it("says why when the template needs a photo the résumé has not got", async () => {
    const { ApiError } = await import("../lib/api-client");
    vi.mocked(apiClient.renderResumeHtml).mockRejectedValueOnce(
      new ApiError(409, "Template 'ats_sidebar' requires a profile photo, but none was provided."),
    );
    await renderPage();
    await waitFor(() => screen.getByText(/requires a profile photo/i));
  });

  // Opening this link directly, or refreshing on it, left the store empty and
  // the page saying there was nothing to preview — the Builder was the only
  // route that fetched. Going back and forward again was the workaround.
  it("fetches the résumé when opened cold", async () => {
    useResumeStore.getState().resetStore();
    await renderPage();
    await waitFor(() => expect(apiClient.getResume).toHaveBeenCalledWith("r1"));
    await waitFor(() => expect(useResumeStore.getState().content?.summary).toBe("Fetched."));
  });

  it("renders the document it just fetched, rather than the empty notice", async () => {
    useResumeStore.getState().resetStore();
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
    expect(screen.queryByText(/nothing to preview/i)).toBeNull();
  });

  // The notice gave a failure, a wait and an empty résumé the same flat
  // treatment: a dashed drop-zone frame, a 13px "title" barely larger than
  // its 11px detail, and no semantics at all.
  it("announces a failure as an alert, and names it as a heading", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockRejectedValueOnce(new Error("boom"));
    await renderPage();
    const alert = await waitFor(() => screen.getByRole("alert"));
    expect(within(alert).getByRole("heading").textContent).toMatch(/couldn.t render/i);
  });

  it("announces a wait politely, not as an alert", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockImplementationOnce(() => new Promise(() => {}));
    await renderPage();
    expect(screen.getByText(/Laying out your résumé/).closest('[role="status"]')).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("gives a failure its own tone rather than the neutral one", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockRejectedValueOnce(new Error("boom"));
    await renderPage();
    const alert = await waitFor(() => screen.getByRole("alert"));
    expect(alert.className).toMatch(/error/);
  });

  it("outranks the detail with the title", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockImplementationOnce(() => new Promise(() => {}));
    await renderPage();
    const heading = screen.getByRole("heading", { name: /laying out/i });
    expect(heading.className).toContain("text-body-lg");
  });

  // The whole point of the preview is knowing what will export. A résumé
  // spilling onto a second page is the thing most worth knowing, and the
  // remedy — go back and turn points off — is on the previous screen.
  it("says how many pages the résumé takes", async () => {
    await renderPage();
    await waitFor(() => expect(screen.getByTestId("page-count").textContent).toMatch(/1 page/i));
  });


  // The Type and Spacing panels write to resume-store. The render request
  // carried only the content, so the server fell back to the résumé row's
  // saved values: the user moved a slider and the document did not move.
  it("renders with the spacing, font and accent currently chosen", async () => {
    useResumeStore.setState({
      templateId: "ats_minimal", lineSpacing: 1.6, paragraphSpacing: 0,
      fontChoice: "serif", accentColor: "#112233",
    } as never);
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
    expect(vi.mocked(apiClient.renderResumeHtml).mock.calls[0][1]).toMatchObject({
      template_id: "ats_minimal",
      line_spacing: 1.6,
      paragraph_spacing: 0,
      font_choice: "serif",
      accent_color: "#112233",
    });
  });

  it("re-renders when the spacing changes", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(1));
    await act(async () => {
      useResumeStore.getState().setSpacing(1.6, 20);
    });
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(2));
    expect(vi.mocked(apiClient.renderResumeHtml).mock.calls[1][1]).toMatchObject({
      line_spacing: 1.6, paragraph_spacing: 20,
    });
  });

  it("re-renders when the font changes", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(1));
    await act(async () => {
      useResumeStore.getState().setFontChoice("serif");
    });
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(2));
  });

  it("renders at the chosen text sizes", async () => {
    useResumeStore.setState({ headingSizeDelta: 1, bodySizeDelta: -1 } as never);
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
    expect(vi.mocked(apiClient.renderResumeHtml).mock.calls[0][1]).toMatchObject({
      heading_size_delta: 1,
      body_size_delta: -1,
    });
  });

  it("re-renders when a text size changes", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(1));
    await act(async () => {
      useResumeStore.getState().setTextSize("body", 1);
    });
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(2));
  });

  // Reported: standard -> small works, small -> standard does not change back.
  // Every earlier test moved the size once, so a round trip was never covered.
  it("goes back to standard after a step away from it", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(1));

    await act(async () => useResumeStore.getState().setTextSize("body", -1));
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(2));
    expect(vi.mocked(apiClient.renderResumeHtml).mock.calls[1][1]).toMatchObject({
      body_size_delta: -1,
    });

    await act(async () => useResumeStore.getState().setTextSize("body", 0));
    await waitFor(() => expect(useResumeStore.getState().bodySizeDelta).toBe(0));
    // Whether by a fresh request or the cached standard render, the document
    // on screen must be the standard one again.
    await waitFor(() => {
      const calls = vi.mocked(apiClient.renderResumeHtml).mock.calls;
      expect(calls[calls.length - 1][1]).toMatchObject({ body_size_delta: 0 });
    });
  });
});

describe("Export when the file cannot be fetched", () => {
  it("opens the PDF in a new tab instead of failing", async () => {
    const { downloadFile } = await import("../lib/download");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    try {
      await downloadFile("https://storage/x.pdf", "Resume.pdf");
      expect(open).toHaveBeenCalledWith("https://storage/x.pdf", "_blank", "noopener");
    } finally {
      open.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("says so when the browser blocks the new tab too", async () => {
    const { downloadFile } = await import("../lib/download");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      await expect(downloadFile("https://storage/x.pdf", "Resume.pdf")).rejects.toThrow(/allow pop-ups/);
    } finally {
      open.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe("downloadFile with the PDF inline", () => {
  // POST /resumes/{id}/pdf returns the PDF itself as a data: URL. Browsers
  // refuse to open data: URLs in a new tab, so it must never rely on the
  // network path or its new-tab fallback — it is decoded in place.
  it("saves a data: URL without fetching it", async () => {
    const { downloadFile } = await import("../lib/download");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const blobs: Blob[] = [];
    const createUrl = vi.fn((b: Blob) => { blobs.push(b); return "blob:x"; });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    try {
      await downloadFile("data:application/pdf;base64,JVBERg==", "Jane Doe - Resume.pdf");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(names).toEqual(["Jane Doe - Resume.pdf"]);
      expect(blobs[0].type).toBe("application/pdf");
      expect(blobs[0].size).toBe(4); // "%PDF"
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe("resumeFileName", () => {
  it("is Firstname-Lastname-Resume.pdf, with no special characters", async () => {
    const { resumeFileName } = await import("../lib/download");
    expect(resumeFileName('Jane\\Doe/: "QA"')).toBe("JaneDoe-QA-Resume.pdf");
    expect(resumeFileName("  José   García ")).toBe("José-García-Resume.pdf");
    expect(resumeFileName("Mary-Jane O'Neil")).toBe("Mary-Jane-ONeil-Resume.pdf");
    expect(resumeFileName("  ")).toBe("Resume.pdf");
    expect(resumeFileName(undefined)).toBe("Resume.pdf");
  });
});

/**
 * The template gallery lives in this page's header, so the Studio preview is
 * where a résumé actually moves from one template to another. Everything that
 * has to happen on that switch has to happen here.
 */
describe("switching template in the Studio preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
    usePrepQuestionsStore.setState({ pending: {}, errors: {}, offer: null });
    useResumeStore.setState({
      resumeId: "r1",
      templateId: "ats_clean",
      content: {
        contact: {}, summary: "Old summary.", experience: [], education: [], skills: [],
      },
    } as never);
  });

  // The prompt was wired into the Builder only — the one route where the
  // template cannot be changed. Moving onto a photo template here used to
  // render the server's refusal instead of asking for a photo.
  it("asks for a photo when the new template needs one", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());

    await act(async () => {
      useResumeStore.getState().setTemplateId("ats_sidebar");
    });

    await waitFor(() => expect(useResumeStore.getState().photoModalOpen).toBe(true));
    expect(screen.getByText(/this template needs a photo/i)).toBeTruthy();
  });

  it("remembers the template to fall back to if the prompt is dismissed", async () => {
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());

    await act(async () => {
      useResumeStore.getState().setTemplateId("ats_professional");
    });
    await waitFor(() => expect(useResumeStore.getState().photoModalOpen).toBe(true));
    expect(useResumeStore.getState().photoModalRevertTo).toBe("ats_clean");

    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    await waitFor(() => expect(useResumeStore.getState().templateId).toBe("ats_clean"));
  });

  it("leaves a photo template alone when the résumé already has a photo", async () => {
    useResumeStore.setState({
      content: {
        contact: { photo_url: "https://example.test/me.png" },
        summary: "", experience: [], education: [], skills: [],
      },
    } as never);
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());

    await act(async () => {
      useResumeStore.getState().setTemplateId("ats_sidebar");
    });
    await waitFor(() => expect(useResumeStore.getState().templateId).toBe("ats_sidebar"));
    expect(useResumeStore.getState().photoModalOpen).toBe(false);
  });

});

describe("a photo the server could not load", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
    usePrepQuestionsStore.setState({ pending: {}, errors: {}, offer: null });
    useResumeStore.setState({
      resumeId: "r1",
      templateId: "ats_sidebar",
      content: {
        contact: { photo_url: "https://example.test/gone.png" },
        summary: "", experience: [], education: [], skills: [],
      },
    } as never);
  });

  // The placeholder is deliberate, but silent is how a grey silhouette ends
  // up in a PDF somebody sends to an employer.
  it("says the portrait on screen is a stand-in", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValueOnce({
      html: "<p>doc</p>",
      photo_placeholder: true,
    });
    await renderPage();
    const note = await waitFor(() => screen.getByText(/photo couldn.t be loaded/i));
    expect(note).toHaveTextContent(/re-upload it before you export/i);
    // The document re-renders by itself on every edit; this is the one time
    // asking for it again can change what is on screen.
    fireEvent.click(screen.getByRole("button", { name: "Load it again" }));
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/photo couldn.t be loaded/i)).toBeNull());
  });

  it("stays quiet when the real photo made it in", async () => {
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValueOnce({
      html: "<p>doc</p>",
      photo_placeholder: false,
    });
    await renderPage();
    await waitFor(() => expect(apiClient.renderResumeHtml).toHaveBeenCalled());
    expect(screen.queryByText(/couldn.t load your photo/i)).toBeNull();
  });
});

describe("Studio — Choose points", () => {
  it("swaps a job's points for the user's own and the job's AI suggestion, only on this résumé", async () => {
    const { getCareerProfile } = await import("@/lib/career-profile-client");
    useResumeStore.setState({
      resumeId: "r1",
      content: {
        contact: {}, summary: "S.", education: [], skills: [],
        experience: [{ company: "Acme", title: "Engineer", start: "2020", bullets: ["Led the rework.", "Mentored two."] }],
      },
    } as never);
    useTailoringStore.setState({ jdId: "jd1" } as never);
    vi.mocked(getCareerProfile).mockResolvedValue({
      experience: [{ company: "Acme", title: "Engineer", bullets: ["Ran the on-call rota."] }], projects: [],
    } as never);
    vi.mocked(apiClient.getLatestSession).mockResolvedValue({
      session_id: "s1", resume_id: "r1", jd_id: "jd1",
      tailored_content: { experience: [{ company: "Acme", title: "Engineer" }] } as never,
      ats_fixes: [{ id: "bullet:k8s", type: "bullet", gap: "Kubernetes", importance: "high", grounded: false,
        text: "Ran Kubernetes clusters.", experience_index: 0, score_delta: 2, default_accept: false }] as never,
    });
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValue({
      html: '<div><span data-field="experience.0.title">Engineer</span><span data-field="experience.0.bullets.0">Led the rework.</span></div>',
    } as never);
    const { container } = await renderPage();
    const choose = await waitFor(() => {
      const el = container.querySelector("[data-canvas]")?.shadowRoot?.querySelector<HTMLElement>("button[data-studio-choose]");
      if (!el) throw new Error("not yet");
      return el;
    });
    fireEvent.pointerOver(container.querySelector("[data-canvas]")!.shadowRoot!.querySelector('[data-field="experience.0.title"]')!);
    act(() => choose.click());
    const dialog = await screen.findByRole("dialog", { name: /engineer · acme/i });
    expect(apiClient.getLatestSession).toHaveBeenCalledWith("jd1");
    const rota = await within(dialog).findByRole("button", { name: /^add: ran the on-call rota/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /^take off: led the rework/i }));
    fireEvent.click(rota);
    fireEvent.click(within(dialog).getByRole("button", { name: /^add: ran kubernetes clusters/i }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /i have done the work/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /apply changes/i }));
    expect(useResumeStore.getState().content?.experience[0].bullets).toEqual([
      "Ran the on-call rota.", "Mentored two.", "Ran Kubernetes clusters.",
    ]);
    expect(screen.queryByRole("dialog", { name: /engineer · acme/i })).toBeNull();
  });
});

describe("Studio — Replace on a point", () => {
  it("opens the point's section with it unticked, and puts the new point in its place", async () => {
    const { getCareerProfile } = await import("@/lib/career-profile-client");
    useResumeStore.setState({
      resumeId: "r1",
      content: {
        contact: {}, summary: "S.", education: [], skills: [],
        experience: [{ company: "Acme", title: "Engineer", start: "2020", bullets: ["Led the rework.", "Mentored two."] }],
      },
    } as never);
    useTailoringStore.setState({ jdId: null } as never);
    vi.mocked(getCareerProfile).mockResolvedValue({
      experience: [{ company: "Acme", title: "Engineer", bullets: ["Ran the on-call rota."] }], projects: [],
    } as never);
    vi.mocked(apiClient.renderResumeHtml).mockResolvedValue({
      html: '<div><span data-field="experience.0.bullets.0">Led the rework.</span><span data-field="experience.0.bullets.1">Mentored two.</span></div>',
    } as never);
    const { container } = await renderPage();
    const root = await waitFor(() => {
      const r = container.querySelector("[data-canvas]")?.shadowRoot;
      if (!r?.querySelector("[data-studio-replace]")) throw new Error("not yet");
      return r;
    });
    fireEvent.pointerOver(root.querySelector('[data-field="experience.0.bullets.0"]')!);
    act(() => root.querySelector<HTMLElement>("[data-studio-replace]")!.click());
    const dialog = await screen.findByRole("dialog", { name: /engineer · acme/i });
    expect(within(dialog).getByRole("button", { name: /empty place, was: led the rework/i })).toBeTruthy();
    fireEvent.click(await within(dialog).findByRole("button", { name: /^add: ran the on-call rota/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /apply changes/i }));
    expect(useResumeStore.getState().content?.experience[0].bullets).toEqual(["Ran the on-call rota.", "Mentored two."]);
  });
});

describe("ATS score tab", () => {
  const report = {
    score: 82, areas: [{ key: "read", label: "Can it be read", points: 30, max: 45, score: 67, status: "pass" }],
    counts: { first: 0, next: 2, passed: 20 }, checks: [],
  };
  beforeEach(() => {
    vi.clearAllMocks();
    useResumeStore.setState({
      resumeId: "r1", content: { contact: {}, summary: "Now.", experience: [], education: [], skills: [] } as never,
      templateId: "ats_clean", draftJdId: null, isDirty: false,
    });
  });

  it("opening it charges nothing; the button scores what is on screen, once", async () => {
    let answer!: (v: unknown) => void;
    vi.mocked(apiClient.atsScore).mockReturnValue(new Promise((r) => { answer = r; }) as never);
    await renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "ATS score" }));
    const button = await screen.findByRole("button", { name: /Get the ATS score/ });
    expect(apiClient.atsCheck).toHaveBeenCalled();
    expect(apiClient.atsScore).not.toHaveBeenCalled();
    act(() => { button.click(); button.click(); });
    expect(apiClient.atsScore).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiClient.atsScore).mock.calls[0]).toMatchObject(["r1", { content: { summary: "Now." }, template_id: "ats_clean" }]);
    await act(async () => answer({ report, locked: true, receipt: "x", text: "", page_count: 1 }));
    expect(await screen.findByRole("img", { name: "ATS score 82 out of 100" })).toBeTruthy();
    // An edit: the score stays, marked as an older version's. Nothing is charged.
    act(() => useResumeStore.setState({ lineSpacing: 1.5 }));
    expect(await screen.findByRole("button", { name: /Score again/ })).toBeTruthy();
    expect(apiClient.atsScore).toHaveBeenCalledTimes(1);
  });

  it("says why when the score is refused", async () => {
    vi.mocked(apiClient.atsScore).mockRejectedValue(new Error("Out of credits: An ATS check costs 3 credits and you have 1."));
    await renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "ATS score" }));
    fireEvent.click(await screen.findByRole("button", { name: /Get the ATS score/ }));
    expect(await screen.findByText(/Out of credits/)).toBeTruthy();
  });
});
