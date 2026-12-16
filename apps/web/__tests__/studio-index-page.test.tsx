// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { push, replace } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => searchParams,
}));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: {
    getResumes: vi.fn(),
    getResume: vi.fn(),
    deleteResume: vi.fn(async () => undefined),
    parseResumeFile: vi.fn(),
    createResume: vi.fn(),
    updateResume: vi.fn(),
    writeSummary: vi.fn(),
    getSubscription: vi.fn(async () => ({ plan: "free", status: "active" })),
  },
}));
vi.mock("@/lib/career-profile-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/career-profile-client")>()),
  getCareerProfile: vi.fn(async () => null),
  fileUnplacedPoints: vi.fn(async () => null),
}));

import StudioIndexPage from "../app/(app)/studio/page";
import { ApiError, apiClient } from "@/lib/api-client";
import { NETWORK_ERROR_MESSAGE } from "@/lib/api-client";
import { getCareerProfile } from "@/lib/career-profile-client";
import { ResumeLimitCancelled } from "@/stores/resume-limit-store";
import { freeName, nameFromFile } from "@/lib/new-resume";

const api = vi.mocked(apiClient);
const row = (id: string, title: string, more = {}) => ({
  id, title, updated_at: "2026-12-10T09:00:00Z", template_id: "ats_clean", content: {}, original_file_name: null, ...more,
}) as never;
const pdf = (name = "cv.pdf") => new File(["%PDF"], name, { type: "application/pdf" });

let qc: QueryClient;
function renderPage(query = "") {
  searchParams = new URLSearchParams(query);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StudioIndexPage />
    </QueryClientProvider>,
  );
}
const pick = (file: File) =>
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
const name = () => screen.getByRole("textbox", { name: "Resume name" }) as HTMLInputElement;
const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  vi.clearAllMocks();
  api.getResumes.mockResolvedValue([]);
  vi.mocked(getCareerProfile).mockResolvedValue(null);
});

describe("Resume Builder", () => {
  it.each(["", "new"])("offers the two ways to start (?%s)", async (query) => {
    renderPage(query);
    expect(await screen.findByRole("link", { name: /Upload existing resume/ })).toHaveAttribute("href", "/studio?new=upload");
    expect(screen.getByRole("link", { name: /Start from scratch/ })).toHaveAttribute("href", "/studio?new=blank");
  });

  it("offers them to someone with résumés too, when they ask for a new one", async () => {
    api.getResumes.mockResolvedValue([row("a", "Old CV")]);
    renderPage("new");
    expect(await screen.findByRole("link", { name: /Upload existing resume/ })).toBeInTheDocument();
    expect(screen.queryByText("Old CV")).toBeNull();
    expect(screen.getByRole("link", { name: "Your resumes" })).toHaveAttribute("href", "/studio");
  });

  // The user, 2026-12-08: the master résumé is deleted from Profile only.
  it("offers no Delete for the master résumé, only for the others", async () => {
    api.getResumes.mockResolvedValueOnce([
      row("m", "Master CV", { is_master: true, updated_at: new Date().toISOString() }), row("o", "Other CV"),
    ]);
    renderPage();
    await screen.findByText("Master CV");
    expect(screen.getAllByRole("button", { name: "Delete resume" })).toHaveLength(1);
    expect(screen.getByText("Master résumé · delete it from Profile")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete resume" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete resume" }));
    await waitFor(() => expect(api.deleteResume).toHaveBeenCalledWith("o"));
  });
});

describe("uploading a résumé", () => {
  // The user, 2026-12-05: after uploading, Parse & Build sat below every
  // template, a scroll away. It is the next thing to press, so it comes
  // right after the upload; the templates follow (Standard is picked).
  it("puts Parse & Build right after the upload, above the templates", async () => {
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    const build = screen.getByRole("button", { name: "Parse & Build Resume" });
    expect(build).toBeEnabled();
    expect(follows(screen.getByText("cv.pdf"), build)).toBe(true);
    expect(follows(build, screen.getByText("Choose a template"))).toBe(true);
    // Enter sends it: the focus was lost with the button that opened the dialog.
    expect(build).toHaveFocus();
    expect(build).toHaveAttribute("type", "submit");
  });

  it("takes a .PDF in capitals and says why it refuses anything else", async () => {
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(new File(["x"], "cv.docx"));
    expect(screen.getByRole("alert")).toHaveTextContent("Only PDF files are supported");
    pick(pdf("CV.PDF"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("CV.PDF")).toBeInTheDocument();
  });

  // The bug (user, 2026-12-17): any reload of the list while a file was being
  // read, the upload's own included, put the list back on screen.
  it("reads once, keeps the progress up while the list reloads, then opens the editor named", async () => {
    api.getResumes.mockResolvedValue([row("a", "Old CV")]);
    let land!: (v: never) => void;
    api.parseResumeFile.mockImplementation(() => new Promise((r) => { land = r; }));
    api.updateResume.mockResolvedValue(row("n", "Analyst CV"));
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    fireEvent.change(name(), { target: { value: "Analyst CV" } });
    const form = name().closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByRole("region", { name: "Reading the upload" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByText(/Uploading your resume/).length).toBeGreaterThan(0);
    expect(api.parseResumeFile).toHaveBeenCalledTimes(1);

    api.getResumes.mockResolvedValue([row("a", "Old CV"), row("b", "Another")]);
    await act(async () => { await qc.refetchQueries({ queryKey: ["resumes"] }); });
    expect(screen.getByRole("region", { name: "Reading the upload" })).toBeInTheDocument();
    expect(screen.queryByText("Old CV")).toBeNull();

    await act(async () => land(row("n", "Jane's Resume")));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/n"));
    expect(api.updateResume).toHaveBeenCalledWith("n", { title: "Analyst CV", expected_updated_at: "2026-12-10T09:00:00Z" });
    expect(qc.getQueryData<{ title: string }>(["resume", "n"])?.title).toBe("Analyst CV");
  });

  it("says what went wrong and tries again with the same file and name", async () => {
    api.parseResumeFile.mockRejectedValueOnce(new ApiError(502, "It couldn't be read. Your credit was refunded."));
    api.parseResumeFile.mockResolvedValueOnce(row("n", "Mine"));
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    fireEvent.change(name(), { target: { value: "Mine" } });
    fireEvent.submit(name().closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your credit was refunded");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/n"));
    expect(api.parseResumeFile.mock.calls.map(([f]) => f.name)).toEqual(["cv.pdf", "cv.pdf"]);
    expect(api.updateResume).not.toHaveBeenCalled();
  });

  it("doesn't read it twice when only the name failed to save", async () => {
    api.parseResumeFile.mockResolvedValue(row("n", "Jane's Resume"));
    api.getResume.mockResolvedValue(row("n", "Jane's Resume"));
    api.updateResume.mockRejectedValueOnce(new ApiError(0, NETWORK_ERROR_MESSAGE)).mockResolvedValueOnce(row("n", "Mine"));
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    fireEvent.change(name(), { target: { value: "Mine" } });
    fireEvent.submit(name().closest("form")!);
    expect(await screen.findByText("The name wasn't saved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/n"));
    expect(api.parseResumeFile).toHaveBeenCalledTimes(1);
  });

  it("finds the résumé a dropped connection made, instead of making another", async () => {
    api.parseResumeFile.mockRejectedValueOnce(new ApiError(0, NETWORK_ERROR_MESSAGE));
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    fireEvent.change(name(), { target: { value: "Mine" } });
    fireEvent.submit(name().closest("form")!);
    await screen.findByRole("alert");
    api.getResumes.mockResolvedValue([row("n", "Mine", { original_file_name: "cv.pdf" })]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/n"));
    expect(api.parseResumeFile).toHaveBeenCalledTimes(1);
  });

  it("goes quietly back to the form when the résumé limit is declined", async () => {
    api.parseResumeFile.mockRejectedValueOnce(new ResumeLimitCancelled());
    renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    fireEvent.submit(name().closest("form")!);
    expect(await screen.findByRole("button", { name: "Parse & Build Resume" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("cv.pdf")).toBeInTheDocument();
  });

  it("leaves the user where they went if they left while it was read", async () => {
    let land!: (v: never) => void;
    api.parseResumeFile.mockImplementation(() => new Promise((r) => { land = r; }));
    const { unmount } = renderPage("new=upload");
    await screen.findByText("Drop your resume here");
    pick(pdf());
    fireEvent.change(name(), { target: { value: "Mine" } });
    fireEvent.submit(name().closest("form")!);
    await waitFor(() => expect(api.parseResumeFile).toHaveBeenCalled());
    unmount();
    await act(async () => land(row("n", "Mine")));
    expect(qc.getQueryData(["resume", "n"])).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("starting from scratch", () => {
  const PROFILE = {
    contact: { name: "Jane Doe", email: "jane@example.com" }, headline: null, summary: "Analyst.",
    experience: [], projects: [], education: [{ institution: "MIT", degree: "BSc" }], skills: ["SQL"], certifications: [],
  };

  it("puts Create Resume above the templates", async () => {
    renderPage("new=blank");
    const create = await screen.findByRole("button", { name: "Create Resume" });
    expect(follows(create, screen.getByText("Choose a template"))).toBe(true);
  });

  it("asks for a name rather than make an untitled one", async () => {
    renderPage("new=blank");
    await screen.findByRole("button", { name: "Create Resume" });
    fireEvent.change(name(), { target: { value: "  " } });
    fireEvent.submit(name().closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Give the resume a name.");
    expect(api.createResume).not.toHaveBeenCalled();
  });

  it("suggests a name that is free, and starts from the profile or from nothing", async () => {
    vi.mocked(getCareerProfile).mockResolvedValue(PROFILE as never);
    api.getResumes.mockResolvedValue([row("a", "Jane Doe's Resume")]);
    api.createResume.mockResolvedValue(row("c", "Jane Doe's Resume (2)"));
    renderPage("new=blank");
    const blank = await screen.findByRole("button", { name: "Blank" });
    expect(name().value).toBe("Jane Doe's Resume (2)");
    fireEvent.click(blank);
    fireEvent.submit(name().closest("form")!);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/studio/c"));
    const made = api.createResume.mock.calls[0][0];
    expect(made.title).toBe("Jane Doe's Resume (2)");
    expect(made.content).toEqual({ contact: PROFILE.contact, experience: [], education: [], skills: [] });
    expect(api.writeSummary).not.toHaveBeenCalled();
  });
});

describe("names", () => {
  it.each([
    ["Priya_Data-Analyst.pdf", "Priya Data Analyst"],
    ["resume.pdf", null],
    ["My CV (2).PDF", null],
    ["Resume final.pdf", null],
  ])("%s -> %s", (file, expected) => expect(nameFromFile(file)).toBe(expected));

  it("numbers one that is taken", () => {
    expect(freeName("A", ["A", "A (2)"])).toBe("A (3)");
    expect(freeName("B", ["A"])).toBe("B");
  });
});
